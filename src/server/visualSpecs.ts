import type { ClaimCard, ConceptCard, CoverageCard, SourceCard } from "./researchCards";
import { getResearchCards } from "./researchCards";
import type { SupportStatus } from "../shared/types";
import { getDb } from "./db/index";
import { getInsightReport, getLatestInsightReport } from "./hub/insightPersistence";
import type { InsightReport } from "./hub/insightEngine";
import { cosineSimilarity } from "./hub/embeddings";

export interface VisualSpecNode {
  id: string;
  label: string;
  kind: "coverage" | "source" | "concept";
  weight: number;
  sourceRef?: string;
  citationHandle?: string;
  metadata: Record<string, unknown>;
}

export interface VisualSpecEdge {
  source: string;
  target: string;
  kind: "represents" | "appears_in" | "related_to" | "prerequisite";
  weight: number;
}

export interface VisualSpecAnnotation {
  kind: "coverage_gap" | "source_warning";
  label: string;
  detail: string;
  sourceRef?: string;
}

export interface SourceCoverageVisualSpec {
  specVersion: 1;
  visualType: "source_coverage_map";
  renderer: "rcc.sourceCoverageMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    sourceCount: number;
    readySourceCount: number;
    passageCount: number;
    tokenEstimate: number;
    kindDistribution: Record<string, number>;
    trustDistribution: Record<string, number>;
  };
}

export interface ConceptMapVisualSpec {
  specVersion: 1;
  visualType: "concept_map";
  renderer: "rcc.conceptMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    topConcepts: Array<{
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
    sourceCount: number;
    conceptCount: number;
  };
}

export interface ClaimEvidenceMatrixVisualSpec {
  specVersion: 1;
  visualType: "claim_evidence_matrix";
  renderer: "rcc.claimEvidenceMatrix.v1";
  title: string;
  claimRefs: string[];
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    statusColumns: Array<{ status: SupportStatus; count: number }>;
    rows: Array<{
      claimRef: string;
      claimText: string;
      supportStatus: SupportStatus;
      confidence: number;
      sourceRefs: string[];
      passageRefs: string[];
      evidenceCount: number;
    }>;
  };
}

export interface LearningPathVisualSpec {
  specVersion: 1;
  visualType: "learning_path";
  renderer: "rcc.learningPath.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    steps: Array<{
      stepNumber: number;
      conceptRef: string;
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
  };
}

export interface SourceComparisonVisualSpec {
  specVersion: 1;
  visualType: "source_comparison_table";
  renderer: "rcc.sourceComparisonTable.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    columns: string[];
    rows: Array<{
      sourceRef: string;
      source: string;
      kind: string;
      trust: string;
      status: string;
      passages: number;
      warnings: string[];
      keywords: string[];
    }>;
  };
}

export interface SourceTimelineVisualSpec {
  specVersion: 1;
  visualType: "source_timeline";
  renderer: "rcc.sourceTimeline.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    events: Array<{
      sourceRef: string;
      label: string;
      date: string;
      trustLabel: string;
      status: string;
    }>;
  };
}

export interface SerendipityGraphVisualSpec {
  specVersion: 1;
  visualType: "serendipity_graph";
  renderer: "rcc.serendipityGraph.v1";
  projectId: string;
  insightReportId: string | null;
  data: {
    mode: string;
    prompt: string;
    pairCount: number;
    pairs: Array<{
      fromId: string;
      toId: string;
      fromLabel: string;
      toLabel: string;
      fromSourceId: string;
      toSourceId: string;
      semanticDistance: number;
      bridge?: string;
      novelty?: string;
    }>;
  };
  nodes: Array<VisualSpecNode & { citationHandle?: string }>;
  edges: Array<VisualSpecEdge & { label?: string }>;
  annotations: VisualSpecAnnotation[];
}

export interface VisualSpecDefinition {
  visualType: SourceCoverageVisualSpec["visualType"] | ConceptMapVisualSpec["visualType"] | ClaimEvidenceMatrixVisualSpec["visualType"] | LearningPathVisualSpec["visualType"] | SourceComparisonVisualSpec["visualType"] | SourceTimelineVisualSpec["visualType"] | SerendipityGraphVisualSpec["visualType"];
  renderer: SourceCoverageVisualSpec["renderer"] | ConceptMapVisualSpec["renderer"] | ClaimEvidenceMatrixVisualSpec["renderer"] | LearningPathVisualSpec["renderer"] | SourceComparisonVisualSpec["renderer"] | SourceTimelineVisualSpec["renderer"] | SerendipityGraphVisualSpec["renderer"];
  label: string;
  intents: string[];
  requiredCards: string[];
  tokenSavingRole: string;
}

export function listVisualSpecDefinitions(): VisualSpecDefinition[] {
  return [
    {
      visualType: "source_coverage_map",
      renderer: "rcc.sourceCoverageMap.v1",
      label: "Source Coverage Map",
      intents: ["coverage_audit", "source_quality", "research_briefing"],
      requiredCards: ["coverageCard", "sourceCards"],
      tokenSavingRole: "Use instead of asking the model to summarize source readiness, trust mix, and coverage gaps from raw project state."
    },
    {
      visualType: "concept_map",
      renderer: "rcc.conceptMap.v1",
      label: "Concept Map",
      intents: ["explain_topic", "visual_analogy", "learning_path"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a compact source-grounded map of repeated concepts before generating diagrams or visual explanations."
    },
    {
      visualType: "claim_evidence_matrix",
      renderer: "rcc.claimEvidenceMatrix.v1",
      label: "Claim Evidence Matrix",
      intents: ["skeptical_review", "claim_check", "evidence_board"],
      requiredCards: ["claimCards", "sourceCards"],
      tokenSavingRole: "Use instead of asking the model to reconstruct claim status, evidence counts, and unsupported gaps from raw artifacts."
    },
    {
      visualType: "learning_path",
      renderer: "rcc.learningPath.v1",
      label: "Learning Path",
      intents: ["learning_path", "explain_topic", "study_guide"],
      requiredCards: ["conceptCards"],
      tokenSavingRole: "Use as an ordered concept sequence for explanations, diagrams, quizzes, and study guides without re-ranking raw passages."
    },
    {
      visualType: "source_comparison_table",
      renderer: "rcc.sourceComparisonTable.v1",
      label: "Source Comparison Table",
      intents: ["compare_sources", "source_quality", "research_briefing"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a compact comparison table for source trust, readiness, passage count, warnings, and keywords."
    },
    {
      visualType: "source_timeline",
      renderer: "rcc.sourceTimeline.v1",
      label: "Source Timeline",
      intents: ["timeline", "research_progress", "source_quality"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a deterministic source chronology for update/progress views without re-reading raw source records."
    },
    {
      visualType: "serendipity_graph",
      renderer: "rcc.serendipityGraph.v1",
      label: "Serendipity Graph",
      intents: ["breakthrough_synthesis", "cross_domain_bridge", "insight_lab"],
      requiredCards: ["insightReport"],
      tokenSavingRole: "Visualize semantically distant passage pairs and insight bridges without re-computing embeddings."
    }
  ];
}

export function buildSourceCoverageVisualSpec(coverage: CoverageCard, sources: SourceCard[]): SourceCoverageVisualSpec {
  return {
    specVersion: 1,
    visualType: "source_coverage_map",
    renderer: "rcc.sourceCoverageMap.v1",
    title: "Source Coverage Map",
    sourceRefs: sources.map((source) => source.sourceId),
    passageRefs: sources.flatMap((source) => source.passageIds),
    nodes: [
      {
        id: "coverage",
        label: "Coverage",
        kind: "coverage",
        weight: coverage.sourceCount,
        metadata: {
          sourceCount: coverage.sourceCount,
          readySourceCount: coverage.readySourceCount,
          passageCount: coverage.passageCount
        }
      },
      ...sources.map((source) => ({
        id: source.sourceId,
        label: source.title,
        kind: "source" as const,
        weight: Math.max(1, source.passageCount),
        sourceRef: source.sourceId,
        citationHandle: source.citationHandle,
        metadata: {
          kind: source.kind,
          trustLabel: source.trustLabel,
          status: source.status,
          wordCount: source.wordCount,
          passageCount: source.passageCount,
          warnings: source.warnings,
          keywords: source.keywords,
          identifiers: source.identifiers
        }
      }))
    ],
    edges: sources.map((source) => ({
      source: "coverage",
      target: source.sourceId,
      kind: "represents" as const,
      weight: source.trustLabel === "primary_source" ? 1 : 0.65
    })),
    annotations: [
      ...coverage.coverageGaps.map((gap) => ({
        kind: "coverage_gap" as const,
        label: gap.label,
        detail: gap.detail
      })),
      ...sources.flatMap((source) => source.warnings.map((warning) => ({
        kind: "source_warning" as const,
        label: warning.replace(/_/g, " "),
        detail: `${source.title} is marked ${warning.replace(/_/g, " ")}.`,
        sourceRef: source.sourceId
      })))
    ],
    data: {
      sourceCount: coverage.sourceCount,
      readySourceCount: coverage.readySourceCount,
      passageCount: coverage.passageCount,
      tokenEstimate: coverage.tokenEstimate,
      kindDistribution: coverage.kindDistribution,
      trustDistribution: coverage.trustDistribution
    }
  };
}

export function buildClaimEvidenceMatrixVisualSpec(claims: ClaimCard[], sources: SourceCard[]): ClaimEvidenceMatrixVisualSpec {
  const sourceIds = new Set(sources.map((source) => source.sourceId));
  const sourceRefs = unique(claims.flatMap((claim) => claim.sourceRefs).filter((sourceRef) => sourceIds.has(sourceRef)));
  const passageRefs = unique(claims.flatMap((claim) => claim.passageRefs));
  const rows = claims.map((claim) => ({
    claimRef: claim.claimId,
    claimText: claim.claimText,
    supportStatus: claim.supportStatus,
    confidence: claim.confidence,
    sourceRefs: claim.sourceRefs,
    passageRefs: claim.passageRefs,
    evidenceCount: claim.passageRefs.length || claim.citationRefs.length
  }));
  const statusColumns = unique(claims.map((claim) => claim.supportStatus)).map((status) => ({
    status,
    count: claims.filter((claim) => claim.supportStatus === status).length
  }));

  return {
    specVersion: 1,
    visualType: "claim_evidence_matrix",
    renderer: "rcc.claimEvidenceMatrix.v1",
    title: "Claim Evidence Matrix",
    claimRefs: claims.map((claim) => claim.claimId),
    sourceRefs,
    passageRefs,
    nodes: [
      ...claims.map((claim) => ({
        id: `claim:${claim.claimId}`,
        label: claim.claimText,
        kind: "concept" as const,
        weight: Math.max(0.1, claim.confidence),
        metadata: {
          supportStatus: claim.supportStatus,
          evidenceCount: claim.passageRefs.length || claim.citationRefs.length
        }
      })),
      ...sources.filter((source) => sourceRefs.includes(source.sourceId)).map((source) => ({
        id: `source:${source.sourceId}`,
        label: source.title,
        kind: "source" as const,
        weight: Math.max(1, source.passageCount),
        sourceRef: source.sourceId,
        citationHandle: source.citationHandle,
        metadata: {
          trustLabel: source.trustLabel,
          warnings: source.warnings
        }
      }))
    ],
    edges: claims.flatMap((claim) => claim.sourceRefs.map((sourceRef) => ({
      source: `claim:${claim.claimId}`,
      target: `source:${sourceRef}`,
      kind: "appears_in" as const,
      weight: claim.supportStatus === "supported" ? 1 : 0.55
    }))),
    annotations: claims
      .filter((claim) => !claim.passageRefs.length || claim.supportStatus === "needs_verification" || claim.supportStatus === "unsupported" || claim.supportStatus === "conflicting")
      .map((claim) => ({
        kind: "coverage_gap" as const,
        label: `${claim.supportStatus.replace(/_/g, " ")} claim`,
        detail: claim.passageRefs.length
          ? `${claim.claimText} needs review because it is marked ${claim.supportStatus.replace(/_/g, " ")}.`
          : `${claim.claimText} has no cited passage evidence.`
      })),
    data: {
      statusColumns,
      rows
    }
  };
}

export function buildLearningPathVisualSpec(concepts: ConceptCard[]): LearningPathVisualSpec {
  const ordered = [...concepts]
    .sort((left, right) =>
      right.sourceRefs.length - left.sourceRefs.length ||
      right.weight - left.weight ||
      left.label.localeCompare(right.label)
    )
    .slice(0, 10);
  const steps = ordered.map((concept, index) => ({
    stepNumber: index + 1,
    conceptRef: concept.conceptId,
    label: concept.label,
    sourceCount: concept.sourceRefs.length,
    passageCount: concept.passageRefs.length,
    weight: concept.weight
  }));

  return {
    specVersion: 1,
    visualType: "learning_path",
    renderer: "rcc.learningPath.v1",
    title: "Learning Path",
    sourceRefs: unique(ordered.flatMap((concept) => concept.sourceRefs)),
    passageRefs: unique(ordered.flatMap((concept) => concept.passageRefs)),
    nodes: ordered.map((concept) => ({
      id: concept.conceptId,
      label: concept.label,
      kind: "concept",
      weight: concept.weight,
      metadata: {
        sourceCount: concept.sourceRefs.length,
        passageCount: concept.passageRefs.length
      }
    })),
    edges: ordered.slice(0, -1).map((concept, index) => ({
      source: concept.conceptId,
      target: ordered[index + 1].conceptId,
      kind: "prerequisite" as const,
      weight: 0.8
    })),
    annotations: ordered.length < 3 ? [{
      kind: "coverage_gap",
      label: "Short learning path",
      detail: "Add more source material to build a richer concept sequence."
    }] : [],
    data: {
      steps
    }
  };
}

export function buildSourceComparisonVisualSpec(sources: SourceCard[]): SourceComparisonVisualSpec {
  return {
    specVersion: 1,
    visualType: "source_comparison_table",
    renderer: "rcc.sourceComparisonTable.v1",
    title: "Source Comparison Table",
    sourceRefs: sources.map((source) => source.sourceId),
    passageRefs: sources.flatMap((source) => source.passageIds),
    nodes: sources.map((source) => ({
      id: `source:${source.sourceId}`,
      label: source.title,
      kind: "source",
      weight: Math.max(1, source.passageCount),
      sourceRef: source.sourceId,
      citationHandle: source.citationHandle,
      metadata: {
        kind: source.kind,
        trustLabel: source.trustLabel,
        status: source.status,
        warnings: source.warnings
      }
    })),
    edges: [],
    annotations: sources.flatMap((source) => source.warnings.map((warning) => ({
      kind: "source_warning" as const,
      label: warning.replace(/_/g, " "),
      detail: `${source.title} has ${warning.replace(/_/g, " ")}.`,
      sourceRef: source.sourceId
    }))),
    data: {
      columns: ["source", "kind", "trust", "status", "passages", "warnings", "keywords"],
      rows: sources.map((source) => ({
        sourceRef: source.sourceId,
        source: source.title,
        kind: source.kind,
        trust: source.trustLabel,
        status: source.status,
        passages: source.passageCount,
        warnings: source.warnings,
        keywords: source.keywords.slice(0, 8)
      }))
    }
  };
}

export function buildSourceTimelineVisualSpec(sources: SourceCard[]): SourceTimelineVisualSpec {
  const ordered = [...sources].sort((left, right) => left.updatedAt.localeCompare(right.updatedAt) || left.title.localeCompare(right.title));
  return {
    specVersion: 1,
    visualType: "source_timeline",
    renderer: "rcc.sourceTimeline.v1",
    title: "Source Timeline",
    sourceRefs: ordered.map((source) => source.sourceId),
    passageRefs: ordered.flatMap((source) => source.passageIds),
    nodes: ordered.map((source) => ({
      id: `source:${source.sourceId}`,
      label: source.title,
      kind: "source",
      weight: Math.max(1, source.passageCount),
      sourceRef: source.sourceId,
      citationHandle: source.citationHandle,
      metadata: {
        updatedAt: source.updatedAt,
        trustLabel: source.trustLabel,
        status: source.status
      }
    })),
    edges: ordered.slice(0, -1).map((source, index) => ({
      source: `source:${source.sourceId}`,
      target: `source:${ordered[index + 1].sourceId}`,
      kind: "related_to" as const,
      weight: 0.5
    })),
    annotations: [],
    data: {
      events: ordered.map((source) => ({
        sourceRef: source.sourceId,
        label: source.title,
        date: source.updatedAt,
        trustLabel: source.trustLabel,
        status: source.status
      }))
    }
  };
}

export function buildConceptMapVisualSpec(sources: SourceCard[]): ConceptMapVisualSpec {
  const sourceRefs = sources.map((source) => source.sourceId);
  const passageRefs = sources.flatMap((source) => source.passageIds);
  const conceptRows = conceptSummaryRows(sources);
  const concepts = conceptRows.slice(0, 16);

  const sourceNodes: VisualSpecNode[] = sources.map((source) => ({
    id: `source:${source.sourceId}`,
    label: source.title,
    kind: "source",
    weight: Math.max(1, source.passageCount),
    sourceRef: source.sourceId,
    citationHandle: source.citationHandle,
    metadata: {
      trustLabel: source.trustLabel,
      status: source.status,
      keywords: source.keywords,
      passageCount: source.passageCount
    }
  }));

  const conceptNodes: VisualSpecNode[] = concepts.map((concept) => ({
    id: `concept:${concept.label}`,
    label: concept.label,
    kind: "concept",
    weight: concept.weight,
    metadata: {
      sourceCount: concept.sourceCount,
      passageCount: concept.passageCount
    }
  }));

  const edges = concepts.flatMap((concept) => {
    const matchingSources = sources.filter((source) => source.keywords.includes(concept.label));
    return matchingSources.map((source): VisualSpecEdge => ({
      source: `concept:${concept.label}`,
      target: `source:${source.sourceId}`,
      kind: "appears_in",
      weight: source.trustLabel === "primary_source" ? 1 : 0.7
    }));
  });

  return {
    specVersion: 1,
    visualType: "concept_map",
    renderer: "rcc.conceptMap.v1",
    title: "Concept Map",
    sourceRefs,
    passageRefs,
    nodes: [...conceptNodes, ...sourceNodes],
    edges,
    annotations: sources
      .filter((source) => source.warnings.length)
      .map((source) => ({
        kind: "source_warning" as const,
        label: `${source.title} warning`,
        detail: `${source.title} has ${source.warnings.map((warning) => warning.replace(/_/g, " ")).join(", ")}.`,
        sourceRef: source.sourceId
      })),
    data: {
      topConcepts: concepts,
      sourceCount: sources.length,
      conceptCount: concepts.length
    }
  };
}

function conceptSummaryRows(sources: SourceCard[]) {
  const counts = new Map<string, { label: string; sourceCount: number; passageCount: number; weight: number; firstSeen: number }>();
  let keywordOrder = 0;
  sources.forEach((source, sourceIndex) => {
    for (const keyword of source.keywords) {
      const label = keyword.toLowerCase().trim();
      if (!label) continue;
      const current = counts.get(label) ?? {
        label,
        sourceCount: 0,
        passageCount: 0,
        weight: 0,
        firstSeen: keywordOrder
      };
      current.sourceCount += 1;
      current.passageCount += source.passageCount;
      current.weight += 1;
      current.firstSeen = Math.min(current.firstSeen, keywordOrder);
      counts.set(label, current);
      keywordOrder += 1;
    }
  });

  return [...counts.values()]
    .sort((left, right) =>
      right.sourceCount - left.sourceCount ||
      right.passageCount - left.passageCount ||
      right.weight - left.weight ||
      left.firstSeen - right.firstSeen ||
      left.label.localeCompare(right.label)
    )
    .map(({ firstSeen: _firstSeen, ...row }) => row);
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

export function getSourceCoverageVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceCoverageVisualSpec(cards.coverageCard, cards.sourceCards);
}

export function getVisualSpecDefinitions() {
  return {
    registryVersion: 1,
    visualSpecs: listVisualSpecDefinitions()
  };
}

export function getConceptMapVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildConceptMapVisualSpec(cards.sourceCards);
}

export function getClaimEvidenceMatrixVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildClaimEvidenceMatrixVisualSpec(cards.claimCards, cards.sourceCards);
}

export function getLearningPathVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildLearningPathVisualSpec(cards.conceptCards);
}

export function getSourceComparisonVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceComparisonVisualSpec(cards.sourceCards);
}

export function getSourceTimelineVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceTimelineVisualSpec(cards.sourceCards);
}

function parsePassageEmbedding(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number) : [];
  } catch {
    return [];
  }
}

function passageSemanticDistance(passageIdA: string, passageIdB: string): number {
  const db = getDb();
  const rows = db.prepare("select id, embedding_json from passages where id in (?, ?)").all(passageIdA, passageIdB) as Array<{ id: string; embedding_json: string | null }>;
  const embedA = parsePassageEmbedding(rows.find((row) => row.id === passageIdA)?.embedding_json ?? null);
  const embedB = parsePassageEmbedding(rows.find((row) => row.id === passageIdB)?.embedding_json ?? null);
  if (!embedA.length || !embedB.length) return 0.5;
  return 1 - cosineSimilarity(embedA, embedB);
}

export function buildSerendipityGraphVisualSpec(report: InsightReport): SerendipityGraphVisualSpec {
  const passages = report.passages;
  const nodes: SerendipityGraphVisualSpec["nodes"] = passages.map((passage, index) => ({
    id: passage.passageId,
    label: passage.title.slice(0, 48),
    kind: "concept" as const,
    weight: passage.score,
    sourceRef: passage.sourceId,
    citationHandle: `S${index + 1}`,
    metadata: {
      nodeKind: "passage",
      documentId: passage.documentId,
      reason: passage.reason,
      preview: passage.content.slice(0, 160)
    }
  }));

  const pairs: SerendipityGraphVisualSpec["data"]["pairs"] = [];
  const edges: SerendipityGraphVisualSpec["edges"] = [];

  for (const connection of report.connections) {
    const fromIndex = Number(connection.fromRef.replace(/\D/g, "")) - 1;
    const toIndex = Number(connection.toRef.replace(/\D/g, "")) - 1;
    const fromPassage = passages[fromIndex];
    const toPassage = passages[toIndex];
    if (!fromPassage || !toPassage) continue;
    const distance = passageSemanticDistance(fromPassage.passageId, toPassage.passageId);
    pairs.push({
      fromId: fromPassage.passageId,
      toId: toPassage.passageId,
      fromLabel: fromPassage.title,
      toLabel: toPassage.title,
      fromSourceId: fromPassage.sourceId,
      toSourceId: toPassage.sourceId,
      semanticDistance: Number(distance.toFixed(3)),
      bridge: connection.bridge,
      novelty: connection.novelty
    });
    edges.push({
      source: fromPassage.passageId,
      target: toPassage.passageId,
      kind: "related_to",
      weight: distance,
      label: connection.bridge.slice(0, 80)
    });
  }

  if (pairs.length === 0 && passages.length >= 2) {
    let bestDistance = -1;
    let bestPair: [typeof passages[0], typeof passages[0]] | null = null;
    for (let i = 0; i < passages.length; i += 1) {
      for (let j = i + 1; j < passages.length; j += 1) {
        if (passages[i].sourceId === passages[j].sourceId) continue;
        const distance = passageSemanticDistance(passages[i].passageId, passages[j].passageId);
        if (distance > bestDistance) {
          bestDistance = distance;
          bestPair = [passages[i], passages[j]];
        }
      }
    }
    if (bestPair) {
      const [fromPassage, toPassage] = bestPair;
      pairs.push({
        fromId: fromPassage.passageId,
        toId: toPassage.passageId,
        fromLabel: fromPassage.title,
        toLabel: toPassage.title,
        fromSourceId: fromPassage.sourceId,
        toSourceId: toPassage.sourceId,
        semanticDistance: Number(bestDistance.toFixed(3))
      });
      edges.push({
        source: fromPassage.passageId,
        target: toPassage.passageId,
        kind: "related_to",
        weight: bestDistance,
        label: "Distant semantic neighbors"
      });
    }
  }

  const annotations: VisualSpecAnnotation[] = [];
  if (report.mode === "serendipity" || report.mode === "breakthrough") {
    annotations.push({
      kind: "coverage_gap",
      label: `${report.mode} mode`,
      detail: `Insight synthesis used ${passages.length} diverse passages across ${new Set(passages.map((passage) => passage.sourceId)).size} sources.`
    });
  }

  return {
    specVersion: 1,
    visualType: "serendipity_graph",
    renderer: "rcc.serendipityGraph.v1",
    projectId: report.projectId,
    insightReportId: report.id,
    data: {
      mode: report.mode,
      prompt: report.prompt,
      pairCount: pairs.length,
      pairs
    },
    nodes,
    edges,
    annotations
  };
}

export function getSerendipityGraphVisualSpec(projectId: string, reportId?: string) {
  const report = reportId ? getInsightReport(reportId) : getLatestInsightReport(projectId);
  if (!report) {
    return {
      specVersion: 1 as const,
      visualType: "serendipity_graph" as const,
      renderer: "rcc.serendipityGraph.v1" as const,
      projectId,
      insightReportId: null,
      data: { mode: "none", prompt: "", pairCount: 0, pairs: [] },
      nodes: [],
      edges: [],
      annotations: [{
        kind: "coverage_gap" as const,
        label: "No insight reports",
        detail: "Run Insight Lab synthesis to populate the serendipity graph."
      }]
    };
  }
  if (report.projectId !== projectId && reportId) {
    throw new Error("Insight report does not belong to this project");
  }
  return buildSerendipityGraphVisualSpec(report);
}
