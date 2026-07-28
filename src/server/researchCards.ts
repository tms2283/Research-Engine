import type { ClaimRecord, CitationRecord, DocumentRecord, Passage, Source, SourceKind, SupportStatus, TrustLabel } from "../shared/types";
import { keywords } from "./utils";
import { getDb } from "./db/index";
import { listSources, listDocuments } from "./hub/sources";
import { listClaims, listCitations } from "./hub/evidence";
import { getProject } from "./hub/projects";
import { rowPassage, Row } from "./hub/common";

export type SourceCardWarning = "metadata_only" | "not_ready" | "low_word_count" | "text_quality_issue";

export interface SourceCard {
  cardVersion: 1;
  sourceId: string;
  title: string;
  kind: SourceKind;
  uri: string | null;
  trustLabel: TrustLabel;
  status: Source["status"];
  citationHandle: string;
  wordCount: number;
  passageCount: number;
  tokenEstimate: number;
  keywords: string[];
  identifiers: Record<string, string>;
  providerProvenance: Record<string, unknown>;
  passageIds: string[];
  warnings: SourceCardWarning[];
  updatedAt: string;
}

export interface CoverageGapCard {
  kind: "low_source_count" | "no_primary_source" | "metadata_only_sources";
  label: string;
  detail: string;
}

export interface CoverageCard {
  cardVersion: 1;
  projectId: string;
  sourceCount: number;
  readySourceCount: number;
  passageCount: number;
  tokenEstimate: number;
  kindDistribution: Record<string, number>;
  trustDistribution: Record<string, number>;
  coverageGaps: CoverageGapCard[];
}

export interface PassageCard {
  cardVersion: 1;
  passageId: string;
  sourceId: string;
  documentId: string;
  citationHandle: string;
  heading: string | null;
  excerpt: string;
  tokenEstimate: number;
  keywords: string[];
}

export interface ClaimCard {
  cardVersion: 1;
  claimId: string;
  claimText: string;
  supportStatus: SupportStatus;
  trustLabel: TrustLabel;
  confidence: number;
  sourceRefs: string[];
  passageRefs: string[];
  citationRefs: string[];
}

export interface ConceptCard {
  cardVersion: 1;
  conceptId: string;
  label: string;
  weight: number;
  sourceRefs: string[];
  passageRefs: string[];
}

export function buildSourceCard(source: Source, documents: DocumentRecord[], passages: Passage[]): SourceCard {
  const sourceDocuments = documents.filter((document) => document.sourceId === source.id);
  const sourcePassages = passages.filter((passage) => passage.sourceId === source.id);
  const wordCount = sourceDocuments.reduce((total, document) => total + document.wordCount, 0);
  const tokenEstimate = sourcePassages.reduce((total, passage) => total + passage.tokenEstimate, 0);
  const textForKeywords = [
    source.title,
    source.summary ?? "",
    ...sourcePassages.slice(0, 8).map((passage) => passage.content)
  ].join("\n");
  const warnings: SourceCardWarning[] = [];
  if (source.status !== "ready") warnings.push("not_ready");
  if (!sourcePassages.length || wordCount === 0) warnings.push("metadata_only");
  if (wordCount > 0 && wordCount < 80) warnings.push("low_word_count");
  if (Array.isArray(source.metadata.textQualityWarnings) && source.metadata.textQualityWarnings.length) warnings.push("text_quality_issue");

  return {
    cardVersion: 1,
    sourceId: source.id,
    title: source.title,
    kind: source.kind,
    uri: source.uri,
    trustLabel: source.trustLabel,
    status: source.status,
    citationHandle: `S-${source.id}`,
    wordCount,
    passageCount: sourcePassages.length,
    tokenEstimate,
    keywords: keywords(textForKeywords, 12),
    identifiers: extractIdentifiers(source),
    providerProvenance: extractProviderProvenance(source.metadata),
    passageIds: sourcePassages.map((passage) => passage.id),
    warnings,
    updatedAt: source.updatedAt
  };
}

export function buildPassageCards(passages: Passage[], sources: Source[]): PassageCard[] {
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const ordinalBySource = new Map<string, number>();
  return passages.map((passage) => {
    const nextOrdinal = (ordinalBySource.get(passage.sourceId) ?? 0) + 1;
    ordinalBySource.set(passage.sourceId, nextOrdinal);
    const source = sourceById.get(passage.sourceId);
    return {
      cardVersion: 1,
      passageId: passage.id,
      sourceId: passage.sourceId,
      documentId: passage.documentId,
      citationHandle: `${source ? `S-${source.id}` : `S-${passage.sourceId}`}:P${nextOrdinal}`,
      heading: passage.heading,
      excerpt: clamp(passage.content, 520),
      tokenEstimate: passage.tokenEstimate,
      keywords: keywords([source?.title ?? "", passage.heading ?? "", passage.content].join("\n"), 10)
    };
  });
}

export function buildClaimCards(claims: ClaimRecord[], citations: CitationRecord[]): ClaimCard[] {
  return claims.map((claim) => {
    const relatedCitations = citations.filter((citation) =>
      citation.artifactId && claim.artifactId && citation.artifactId === claim.artifactId ||
      citation.sourceId === claim.sourceId
    );
    const sourceRefs = unique([
      claim.sourceId,
      ...relatedCitations.map((citation) => citation.sourceId)
    ].filter((value): value is string => Boolean(value)));
    const passageRefs = unique(relatedCitations.map((citation) => citation.passageId).filter((value): value is string => Boolean(value)));
    return {
      cardVersion: 1,
      claimId: claim.id,
      claimText: claim.claimText,
      supportStatus: claim.supportStatus,
      trustLabel: claim.trustLabel,
      confidence: claim.confidence,
      sourceRefs,
      passageRefs,
      citationRefs: relatedCitations.map((citation) => citation.id)
    };
  });
}

export function buildConceptCards(sourceCards: SourceCard[], passageCards: PassageCard[]): ConceptCard[] {
  const concepts = new Map<string, { label: string; weight: number; sourceRefs: Set<string>; passageRefs: Set<string>; firstSeen: number }>();
  let order = 0;

  for (const source of sourceCards) {
    for (const keyword of source.keywords) {
      addConcept(concepts, keyword, order, [source.sourceId], source.passageIds);
      order += 1;
    }
  }
  for (const passage of passageCards) {
    for (const keyword of passage.keywords) {
      addConcept(concepts, keyword, order, [passage.sourceId], [passage.passageId]);
      order += 1;
    }
  }

  return [...concepts.values()]
    .sort((left, right) =>
      right.sourceRefs.size - left.sourceRefs.size ||
      right.weight - left.weight ||
      left.firstSeen - right.firstSeen ||
      left.label.localeCompare(right.label)
    )
    .slice(0, 32)
    .map((concept) => ({
      cardVersion: 1,
      conceptId: `concept:${concept.label}`,
      label: concept.label,
      weight: concept.weight,
      sourceRefs: [...concept.sourceRefs],
      passageRefs: [...concept.passageRefs]
    }));
}

export function buildCoverageCard(projectId: string, cards: SourceCard[]): CoverageCard {
  const kindDistribution = countBy(cards, (card) => card.kind);
  const trustDistribution = countBy(cards, (card) => card.trustLabel);
  const sourceCount = cards.length;
  const readySourceCount = cards.filter((card) => card.status === "ready").length;
  const passageCount = cards.reduce((total, card) => total + card.passageCount, 0);
  const tokenEstimate = cards.reduce((total, card) => total + card.tokenEstimate, 0);
  const coverageGaps: CoverageGapCard[] = [];

  if (sourceCount > 0 && sourceCount < 4) {
    coverageGaps.push({
      kind: "low_source_count",
      label: "Low source count",
      detail: "The project has fewer than four sources, so coverage is probably narrow."
    });
  }
  if (sourceCount > 0 && !cards.some((card) => card.trustLabel === "primary_source")) {
    coverageGaps.push({
      kind: "no_primary_source",
      label: "No primary source",
      detail: "No current source is labeled as primary evidence."
    });
  }
  if (cards.some((card) => card.warnings.includes("metadata_only"))) {
    coverageGaps.push({
      kind: "metadata_only_sources",
      label: "Metadata-only sources",
      detail: "At least one source has no passage text, so generation should not treat it as fetched content."
    });
  }

  return {
    cardVersion: 1,
    projectId,
    sourceCount,
    readySourceCount,
    passageCount,
    tokenEstimate,
    kindDistribution,
    trustDistribution,
    coverageGaps
  };
}

function addConcept(
  concepts: Map<string, { label: string; weight: number; sourceRefs: Set<string>; passageRefs: Set<string>; firstSeen: number }>,
  keyword: string,
  order: number,
  sourceRefs: string[],
  passageRefs: string[]
) {
  const label = keyword.toLowerCase().trim();
  if (!label) return;
  const current = concepts.get(label) ?? {
    label,
    weight: 0,
    sourceRefs: new Set<string>(),
    passageRefs: new Set<string>(),
    firstSeen: order
  };
  current.weight += 1;
  for (const sourceRef of sourceRefs) current.sourceRefs.add(sourceRef);
  for (const passageRef of passageRefs) current.passageRefs.add(passageRef);
  current.firstSeen = Math.min(current.firstSeen, order);
  concepts.set(label, current);
}

function extractIdentifiers(source: Source) {
  const identifiers: Record<string, string> = {};
  const dedupeKey = typeof source.metadata.dedupeKey === "string" ? source.metadata.dedupeKey : "";
  const doi = doiFromText(dedupeKey) || doiFromText(source.uri ?? "");
  if (doi) identifiers.doi = doi;
  return identifiers;
}

function extractProviderProvenance(metadata: Record<string, unknown>) {
  return Object.fromEntries(Object.entries({
    discoverySourceId: metadata.discoverySourceId,
    discoverySourceName: metadata.discoverySourceName,
    sourceMode: metadata.sourceMode,
    redundancyCount: metadata.redundancyCount,
    textQualityWarnings: metadata.textQualityWarnings,
    textRepairApplied: metadata.textRepairApplied
  }).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

function doiFromText(value: string) {
  const normalized = value.replace(/^doi:/i, "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  const match = normalized.match(/\b10\.\d{4,9}\/[^\s"'<>]+/i);
  return match?.[0].replace(/[).,;]+$/, "");
}

function countBy<T>(items: T[], getKey: (item: T) => string) {
  return items.reduce<Record<string, number>>((counts, item) => {
    const key = getKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

function clamp(value: string, max: number) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

export function getResearchCards(projectId: string) {
  getProject(projectId);
  const db = getDb();
  const sources = listSources(projectId);
  const documents = listDocuments(projectId);
  const passages = db.prepare("select * from passages where project_id = ? order by source_id, ordinal")
    .all(projectId)
    .map((row) => rowPassage(row as Row));
  const sourceCards = sources.map((source) => buildSourceCard(source, documents, passages));
  const passageCards = buildPassageCards(passages, sources);
  const claimCards = buildClaimCards(listClaims(projectId), listCitations(projectId));
  const conceptCards = buildConceptCards(sourceCards, passageCards);
  return {
    cardSetVersion: 1,
    projectId,
    sourceCards,
    passageCards,
    claimCards,
    conceptCards,
    coverageCard: buildCoverageCard(projectId, sourceCards)
  };
}
