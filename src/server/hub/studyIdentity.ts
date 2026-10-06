import { createHash } from "node:crypto";

/**
 * Study-level identity resolution deliberately favours false negatives over
 * false positives.  A record is a report about a study; this module only puts
 * reports in one study cluster when an identifier, declared relationship, or
 * unusually strong metadata match supports that decision.
 */
export type StudyRecordKind =
  | "publication"
  | "preprint"
  | "protocol"
  | "trial_registration"
  | "dataset"
  | "correction"
  | "retraction"
  | "follow_up"
  | "conference_abstract";

export type StudyIdentifierType = "doi" | "pmid" | "arxiv" | "registry_accession" | "dataset_id";

export interface StudyIdentifiers {
  doi?: string | string[] | null;
  pmid?: string | string[] | null;
  arxiv?: string | string[] | null;
  registryAccession?: string | string[] | null;
  datasetId?: string | string[] | null;
}

export interface StudyRecord {
  id: string;
  kind: StudyRecordKind;
  title?: string | null;
  authors?: string[] | null;
  year?: number | null;
  sampleSize?: number | null;
  intervention?: string | null;
  identifiers?: StudyIdentifiers | null;
  /** Shorthand identifier fields are accepted so discovery adapters need not reshape their records. */
  doi?: string | null;
  pmid?: string | null;
  arxiv?: string | null;
  registryAccession?: string | null;
  datasetId?: string | null;
  /** Explicit statements are stronger than text similarity, including correction/retraction links. */
  relatedRecordIds?: string[] | null;
  relatedIdentifiers?: StudyIdentifiers | null;
  retractsDoi?: string | null;
  correctsDoi?: string | null;
  updatesDoi?: string | null;
  provenance?: Record<string, unknown> | null;
}

export type StudyIdentityDebtCode =
  | "duplicate_record_id"
  | "missing_title"
  | "missing_authors"
  | "missing_year"
  | "missing_identifiers"
  | "invalid_identifier"
  | "unresolved_candidate"
  | "identifier_conflict"
  | "pair_comparison_cap_reached";

export interface StudyIdentityDebt {
  code: StudyIdentityDebtCode;
  recordIds: string[];
  detail: string;
  candidateScore?: number;
  identifiers?: Partial<Record<StudyIdentifierType, string[]>>;
}

export interface StudyIdentityEdge {
  id: string;
  fromRecordId: string;
  toRecordId: string;
  decision: "merged" | "blocked" | "unresolved";
  method: "exact_identifier" | "declared_relation" | "scored_metadata";
  score: number;
  identifiers: Partial<Record<StudyIdentifierType, string[]>>;
  rationale: string[];
  provenance: {
    from: Record<string, unknown> | null;
    to: Record<string, unknown> | null;
    source: "record_identifier" | "record_relationship" | "normalized_metadata";
  };
}

export interface StudyCluster {
  id: string;
  recordIds: string[];
  kinds: StudyRecordKind[];
  identifiers: Partial<Record<StudyIdentifierType, string[]>>;
  edgeIds: string[];
  status: {
    retracted: boolean;
    correctionRecordIds: string[];
    retractionRecordIds: string[];
  };
  /** Traceable inheritance is emitted only when a correction/retraction has a linked target. */
  inheritance: Array<{ fromRecordId: string; toRecordId: string; kind: "correction" | "retraction"; edgeId: string }>;
}

export interface StudyIdentityResolution {
  schemaVersion: "study_identity_resolution_v1";
  clusters: StudyCluster[];
  edges: StudyIdentityEdge[];
  unresolved: StudyIdentityDebt[];
  receipt: {
    digest: string;
    algorithm: "study_identity_resolution_v1";
    recordCount: number;
    comparedPairCount: number;
    maxPairComparisons: number;
  };
}

export interface StudyIdentityOptions {
  /** Lower values are useful for bounded batch workers. Values may never exceed 250,000. */
  maxPairComparisons?: number;
}

const MAX_RECORDS = 5000;
const MAX_PAIR_COMPARISONS = 250_000;
const AUTO_MERGE_SCORE = 0.9;
const IDENTIFIER_TYPES: StudyIdentifierType[] = ["doi", "pmid", "arxiv", "registry_accession", "dataset_id"];

interface NormalizedRecord {
  input: StudyRecord;
  id: string;
  identifiers: Record<StudyIdentifierType, string[]>;
  relatedIdentifiers: Record<StudyIdentifierType, string[]>;
  title: string;
  titleTokens: string[];
  authorTokens: string[];
  year: number | null;
  sampleSize: number | null;
  interventionTokens: string[];
}

interface Candidate {
  left: NormalizedRecord;
  right: NormalizedRecord;
  method: StudyIdentityEdge["method"];
  score: number;
  identifiers: Partial<Record<StudyIdentifierType, string[]>>;
  rationale: string[];
}

/** Resolve a bounded batch into deterministic, auditable study clusters. */
export function resolveStudyIdentities(records: StudyRecord[], options: StudyIdentityOptions = {}): StudyIdentityResolution {
  if (records.length > MAX_RECORDS) throw new RangeError(`Study identity resolution accepts at most ${MAX_RECORDS} records.`);
  const maxPairComparisons = Math.min(Math.max(0, Math.floor(options.maxPairComparisons ?? MAX_PAIR_COMPARISONS)), MAX_PAIR_COMPARISONS);
  const debts: StudyIdentityDebt[] = [];
  const byId = new Map<string, StudyRecord>();
  for (const record of records) {
    const id = record.id?.trim();
    if (!id) throw new Error("Study records require a non-blank id.");
    if (byId.has(id)) {
      debts.push({ code: "duplicate_record_id", recordIds: [id], detail: "Duplicate record id was ignored after its first occurrence." });
    } else {
      byId.set(id, { ...record, id });
    }
  }

  const normalized = [...byId.values()].map((record) => normalizeRecord(record, debts)).sort((a, b) => a.id.localeCompare(b.id));
  const normalizedById = new Map(normalized.map((record) => [record.id, record]));
  const union = new ConflictAwareUnion(normalized);
  const edges: StudyIdentityEdge[] = [];
  const inheritance: StudyCluster["inheritance"] = [];

  const explicit = explicitCandidates(normalized, normalizedById);
  for (const candidate of explicit) {
    addCandidate(candidate, union, edges, debts, inheritance);
  }

  const metadata = metadataCandidates(normalized, maxPairComparisons);
  if (metadata.capped) {
    debts.push({ code: "pair_comparison_cap_reached", recordIds: [], detail: `Metadata candidate comparisons were capped at ${maxPairComparisons}.` });
  }
  for (const candidate of metadata.candidates) {
    addCandidate(candidate, union, edges, debts, inheritance);
  }

  const clusters = materializeClusters(normalized, union, edges, inheritance);
  const sortedDebts = debts.sort(debtOrder);
  const receiptPayload = {
    schemaVersion: "study_identity_resolution_v1",
    clusters: clusters.map((cluster) => ({ ...cluster, edgeIds: [...cluster.edgeIds] })),
    edges: edges.map((edge) => ({ ...edge })),
    unresolved: sortedDebts,
    comparedPairCount: metadata.comparedPairCount,
    maxPairComparisons
  };
  return {
    schemaVersion: "study_identity_resolution_v1",
    clusters,
    edges,
    unresolved: sortedDebts,
    receipt: {
      digest: digest(receiptPayload),
      algorithm: "study_identity_resolution_v1",
      recordCount: normalized.length,
      comparedPairCount: metadata.comparedPairCount,
      maxPairComparisons
    }
  };
}

/** Singular spelling retained for callers that model a batch as one resolution operation. */
export const resolveStudyIdentity = resolveStudyIdentities;

function normalizeRecord(record: StudyRecord, debts: StudyIdentityDebt[]): NormalizedRecord {
  const invalid: string[] = [];
  const identifiers = normalizeIdentifiers(record.identifiers, record, invalid);
  const relationshipFields: StudyIdentifiers = {
    ...(record.relatedIdentifiers ?? {}),
    doi: values(record.relatedIdentifiers?.doi).concat(values(record.retractsDoi), values(record.correctsDoi), values(record.updatesDoi))
  };
  const relatedIdentifiers = normalizeIdentifiers(relationshipFields, {}, invalid);
  if (invalid.length) debts.push({ code: "invalid_identifier", recordIds: [record.id], detail: `Ignored invalid identifiers: ${[...new Set(invalid)].sort().join(", ")}.` });
  if (!Object.values(identifiers).some((items) => items.length)) debts.push({ code: "missing_identifiers", recordIds: [record.id], detail: "No normalized persistent identifier was supplied." });
  const title = normalizeText(record.title);
  const authorTokens = unique((record.authors ?? []).flatMap(authorTokensFor));
  const year = validYear(record.year) ? record.year : null;
  const sampleSize = typeof record.sampleSize === "number" && Number.isFinite(record.sampleSize) && record.sampleSize > 0 ? record.sampleSize : null;
  if (!title) debts.push({ code: "missing_title", recordIds: [record.id], detail: "Missing title prevents metadata-only resolution." });
  if (!authorTokens.length) debts.push({ code: "missing_authors", recordIds: [record.id], detail: "Missing authors weakens metadata-only resolution." });
  if (year === null) debts.push({ code: "missing_year", recordIds: [record.id], detail: "Missing year weakens metadata-only resolution." });
  return { input: record, id: record.id, identifiers, relatedIdentifiers, title, titleTokens: tokens(title), authorTokens, year, sampleSize, interventionTokens: tokens(normalizeText(record.intervention)) };
}

function normalizeIdentifiers(source: StudyIdentifiers | null | undefined, shorthand: Partial<StudyRecord>, invalid: string[]) {
  const raw: Record<StudyIdentifierType, string[]> = {
    doi: values(source?.doi).concat(values(shorthand.doi)),
    pmid: values(source?.pmid).concat(values(shorthand.pmid)),
    arxiv: values(source?.arxiv).concat(values(shorthand.arxiv)),
    registry_accession: values(source?.registryAccession).concat(values(shorthand.registryAccession)),
    dataset_id: values(source?.datasetId).concat(values(shorthand.datasetId))
  };
  const normalized = {} as Record<StudyIdentifierType, string[]>;
  for (const type of IDENTIFIER_TYPES) {
    normalized[type] = unique(raw[type].map((value) => normalizeIdentifier(type, value)).filter((value): value is string => {
      if (value) return true;
      invalid.push(type);
      return false;
    })).sort();
  }
  return normalized;
}

function normalizeIdentifier(type: StudyIdentifierType, value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return null;
  if (type === "doi") {
    const doi = cleaned.replace(/^doi:\s*/i, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/[.,;]+$/, "").toLowerCase();
    return /^10\.\d{4,9}\/.+/.test(doi) ? doi : null;
  }
  if (type === "pmid") {
    const pmid = cleaned.replace(/^pmid:\s*/i, "");
    return /^\d{1,10}$/.test(pmid) ? pmid : null;
  }
  if (type === "arxiv") {
    const arxiv = cleaned.replace(/^arxiv:\s*/i, "").replace(/^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\//i, "").replace(/\.pdf$/i, "").replace(/v\d+$/i, "").toLowerCase();
    return /^(?:\d{4}\.\d{4,5}|[a-z-]+\/\d{7})$/.test(arxiv) ? arxiv : null;
  }
  if (type === "registry_accession") {
    const accession = cleaned.toUpperCase().replace(/\s+/g, "");
    return /^[A-Z0-9][A-Z0-9._/-]{2,}$/.test(accession) ? accession : null;
  }
  const dataset = cleaned.replace(/^https?:\/\//i, "").replace(/\/$/, "").toLowerCase();
  return dataset.length >= 3 ? dataset : null;
}

function explicitCandidates(records: NormalizedRecord[], byId: Map<string, NormalizedRecord>): Candidate[] {
  const candidates = new Map<string, Candidate>();
  const identifierIndex = new Map<string, NormalizedRecord[]>();
  for (const record of records) for (const type of IDENTIFIER_TYPES) for (const value of record.identifiers[type]) {
    const key = identifierKey(type, value);
    const group = identifierIndex.get(key) ?? [];
    group.push(record);
    identifierIndex.set(key, group);
  }
  for (const [key, group] of [...identifierIndex.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const [type, value] = key.split("\u0000", 2) as [StudyIdentifierType, string];
    const ordered = group.sort((a, b) => a.id.localeCompare(b.id));
    for (let index = 1; index < ordered.length; index++) {
      const candidate = candidateFor(ordered[0], ordered[index], "exact_identifier", 1, { [type]: [value] }, [`exact_${type}:${value}`]);
      putCandidate(candidates, candidate);
    }
  }
  for (const record of records) {
    for (const targetId of unique(record.input.relatedRecordIds ?? []).sort()) {
      const target = byId.get(targetId);
      if (target && target.id !== record.id) putCandidate(candidates, candidateFor(record, target, "declared_relation", 1, {}, ["declared_related_record_id"]));
    }
    for (const type of IDENTIFIER_TYPES) for (const value of record.relatedIdentifiers[type]) {
      for (const target of identifierIndex.get(identifierKey(type, value)) ?? []) {
        if (target.id !== record.id) putCandidate(candidates, candidateFor(record, target, "declared_relation", 1, { [type]: [value] }, [`declared_related_${type}:${value}`]));
      }
    }
  }
  return [...candidates.values()].sort(candidateOrder);
}

function metadataCandidates(records: NormalizedRecord[], maximum: number) {
  const buckets = new Map<string, NormalizedRecord[]>();
  for (const record of records) {
    if (!record.titleTokens.length) continue;
    for (const key of candidateKeys(record)) {
      const items = buckets.get(key) ?? [];
      items.push(record);
      buckets.set(key, items);
    }
  }
  const pairs = new Set<string>();
  let capped = false;
  for (const [, group] of [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const ordered = group.sort((a, b) => a.id.localeCompare(b.id));
    for (let left = 0; left < ordered.length; left++) for (let right = left + 1; right < ordered.length; right++) {
      const key = pairKey(ordered[left].id, ordered[right].id);
      if (pairs.has(key)) continue;
      if (pairs.size >= maximum) { capped = true; continue; }
      pairs.add(key);
    }
  }
  const byId = new Map(records.map((record) => [record.id, record]));
  const candidates: Candidate[] = [];
  for (const key of [...pairs].sort()) {
    const [leftId, rightId] = key.split("\u0000");
    const left = byId.get(leftId)!;
    const right = byId.get(rightId)!;
    const score = metadataScore(left, right);
    if (score.score >= AUTO_MERGE_SCORE) candidates.push(candidateFor(left, right, "scored_metadata", score.score, {}, score.rationale));
    else if (score.score >= 0.65) candidates.push(candidateFor(left, right, "scored_metadata", score.score, {}, score.rationale));
  }
  return { candidates: candidates.sort(candidateOrder), comparedPairCount: pairs.size, capped };
}

function candidateKeys(record: NormalizedRecord) {
  const title = record.titleTokens;
  const keys = [`title:${title.slice(0, 5).join(" ")}`];
  if (title.length >= 3) keys.push(`title3:${title.slice(0, 3).join(" ")}`);
  if (record.authorTokens[0]) keys.push(`author_title:${record.authorTokens[0]}:${title.slice(0, 2).join(" ")}`);
  return unique(keys);
}

function metadataScore(left: NormalizedRecord, right: NormalizedRecord) {
  const title = jaccard(left.titleTokens, right.titleTokens);
  const authors = jaccard(left.authorTokens, right.authorTokens);
  const year = left.year !== null && right.year !== null ? (Math.abs(left.year - right.year) <= 1 ? 1 : Math.abs(left.year - right.year) <= 2 ? 0.4 : 0) : 0;
  const sample = sampleSimilarity(left.sampleSize, right.sampleSize);
  const intervention = jaccard(left.interventionTokens, right.interventionTokens);
  let score = title * 0.6 + authors * 0.2 + year * 0.1 + sample * 0.05 + intervention * 0.05;
  const rationale = [`title_similarity:${round(title)}`, `author_similarity:${round(authors)}`, `year_similarity:${round(year)}`];
  if (left.sampleSize !== null && right.sampleSize !== null) rationale.push(`sample_similarity:${round(sample)}`);
  if (left.interventionTokens.length && right.interventionTokens.length) rationale.push(`intervention_similarity:${round(intervention)}`);
  if (left.sampleSize !== null && right.sampleSize !== null && sample < 0.5) { score -= 0.25; rationale.push("sample_size_conflict_penalty"); }
  if (left.interventionTokens.length && right.interventionTokens.length && intervention === 0) { score -= 0.15; rationale.push("intervention_conflict_penalty"); }
  // Exact title alone is intentionally insufficient; author and year corroboration are required.
  if (title === 1 && authors < 0.5) { score = Math.min(score, 0.89); rationale.push("insufficient_author_corroboration"); }
  if (title === 1 && year === 0) { score = Math.min(score, 0.89); rationale.push("incompatible_or_missing_year"); }
  return { score: Math.max(0, Math.min(1, score)), rationale };
}

function addCandidate(candidate: Candidate, union: ConflictAwareUnion, edges: StudyIdentityEdge[], debts: StudyIdentityDebt[], inheritance: StudyCluster["inheritance"]) {
  const mergeable = candidate.method !== "scored_metadata" || candidate.score >= AUTO_MERGE_SCORE;
  const conflict = mergeable ? union.conflict(candidate.left.id, candidate.right.id) : null;
  const decision: StudyIdentityEdge["decision"] = !mergeable ? "unresolved" : conflict ? "blocked" : "merged";
  const edge: StudyIdentityEdge = {
    id: `sie_${digest({ from: candidate.left.id, to: candidate.right.id, method: candidate.method, identifiers: candidate.identifiers, rationale: candidate.rationale }).slice(7, 31)}`,
    fromRecordId: candidate.left.id,
    toRecordId: candidate.right.id,
    decision,
    method: candidate.method,
    score: candidate.score,
    identifiers: candidate.identifiers,
    rationale: conflict ? [...candidate.rationale, `blocked_${conflict}`] : candidate.rationale,
    provenance: { from: candidate.left.input.provenance ?? null, to: candidate.right.input.provenance ?? null, source: candidate.method === "exact_identifier" ? "record_identifier" : candidate.method === "declared_relation" ? "record_relationship" : "normalized_metadata" }
  };
  edges.push(edge);
  if (decision === "merged") {
    union.merge(candidate.left.id, candidate.right.id);
    const special = [candidate.left, candidate.right].find((record) => record.input.kind === "correction" || record.input.kind === "retraction");
    if (special) inheritance.push({
      fromRecordId: special.id,
      toRecordId: special.id === candidate.left.id ? candidate.right.id : candidate.left.id,
      kind: special.input.kind === "correction" ? "correction" : "retraction",
      edgeId: edge.id
    });
  } else if (decision === "blocked") {
    debts.push({ code: "identifier_conflict", recordIds: [candidate.left.id, candidate.right.id].sort(), detail: `Merge blocked by incompatible ${conflict}.`, identifiers: conflict ? { [conflict]: [...union.values(candidate.left.id, conflict), ...union.values(candidate.right.id, conflict)].sort() } : undefined });
  } else {
    debts.push({ code: "unresolved_candidate", recordIds: [candidate.left.id, candidate.right.id].sort(), detail: "Metadata similarity did not meet the high auto-merge threshold.", candidateScore: candidate.score });
  }
}

class ConflictAwareUnion {
  private parent = new Map<string, string>();
  private valuesByRoot = new Map<string, Record<StudyIdentifierType, Set<string>>>();
  constructor(records: NormalizedRecord[]) {
    for (const record of records) {
      this.parent.set(record.id, record.id);
      this.valuesByRoot.set(record.id, Object.fromEntries(IDENTIFIER_TYPES.map((type) => [type, new Set(record.identifiers[type])])) as Record<StudyIdentifierType, Set<string>>);
    }
  }
  root(id: string): string { const parent = this.parent.get(id)!; if (parent === id) return id; const root = this.root(parent); this.parent.set(id, root); return root; }
  values(id: string, type: StudyIdentifierType) { return [...this.valuesByRoot.get(this.root(id))![type]].sort(); }
  conflict(left: string, right: string): StudyIdentifierType | null {
    const a = this.valuesByRoot.get(this.root(left))!;
    const b = this.valuesByRoot.get(this.root(right))!;
    // Registry and dataset accessions identify the underlying study/data asset;
    // DOI/PMID/arXiv identify reports and may legitimately differ within a study.
    for (const type of ["registry_accession", "dataset_id"] as StudyIdentifierType[]) {
      if (a[type].size && b[type].size && ![...a[type]].some((value) => b[type].has(value))) return type;
    }
    return null;
  }
  merge(left: string, right: string) {
    let a = this.root(left); let b = this.root(right); if (a === b) return;
    if (a.localeCompare(b) > 0) [a, b] = [b, a];
    this.parent.set(b, a);
    const target = this.valuesByRoot.get(a)!; const source = this.valuesByRoot.get(b)!;
    for (const type of IDENTIFIER_TYPES) for (const value of source[type]) target[type].add(value);
    this.valuesByRoot.delete(b);
  }
}

function materializeClusters(records: NormalizedRecord[], union: ConflictAwareUnion, edges: StudyIdentityEdge[], inheritance: StudyCluster["inheritance"]): StudyCluster[] {
  const members = new Map<string, NormalizedRecord[]>();
  for (const record of records) { const root = union.root(record.id); const group = members.get(root) ?? []; group.push(record); members.set(root, group); }
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
  return [...members.values()].map((group) => {
    const recordIds = group.map((record) => record.id).sort();
    const identifiers = {} as Partial<Record<StudyIdentifierType, string[]>>;
    for (const type of IDENTIFIER_TYPES) { const values = unique(group.flatMap((record) => record.identifiers[type])).sort(); if (values.length) identifiers[type] = values; }
    const clusterInheritance = inheritance.filter((item) => recordIds.includes(item.fromRecordId) && recordIds.includes(item.toRecordId)).sort((a, b) => a.edgeId.localeCompare(b.edgeId));
    const edgeIds = edges.filter((edge) => edge.decision === "merged" && recordIds.includes(edge.fromRecordId) && recordIds.includes(edge.toRecordId)).map((edge) => edge.id).sort();
    const _usedEdgeById = edgeById; // preserves a simple audit lookup when inspected in a debugger.
    void _usedEdgeById;
    return {
      id: `study_${digest({ recordIds, identifiers }).slice(7, 31)}`,
      recordIds,
      kinds: unique(group.map((record) => record.input.kind)).sort() as StudyRecordKind[],
      identifiers,
      edgeIds,
      status: { retracted: group.some((record) => record.input.kind === "retraction"), correctionRecordIds: group.filter((record) => record.input.kind === "correction").map((record) => record.id).sort(), retractionRecordIds: group.filter((record) => record.input.kind === "retraction").map((record) => record.id).sort() },
      inheritance: clusterInheritance
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

function candidateFor(left: NormalizedRecord, right: NormalizedRecord, method: Candidate["method"], score: number, identifiers: Candidate["identifiers"], rationale: string[]): Candidate {
  return left.id.localeCompare(right.id) <= 0 ? { left, right, method, score, identifiers, rationale: unique(rationale).sort() } : { left: right, right: left, method, score, identifiers, rationale: unique(rationale).sort() };
}
function putCandidate(candidates: Map<string, Candidate>, candidate: Candidate) { const key = `${candidate.method}\u0000${pairKey(candidate.left.id, candidate.right.id)}`; const prior = candidates.get(key); if (!prior) candidates.set(key, candidate); else candidates.set(key, { ...candidate, identifiers: mergeIdentifierObjects(prior.identifiers, candidate.identifiers), rationale: unique([...prior.rationale, ...candidate.rationale]).sort() }); }
function mergeIdentifierObjects(a: Candidate["identifiers"], b: Candidate["identifiers"]) { const output: Candidate["identifiers"] = {}; for (const type of IDENTIFIER_TYPES) { const values = unique([...(a[type] ?? []), ...(b[type] ?? [])]).sort(); if (values.length) output[type] = values; } return output; }
function candidateOrder(a: Candidate, b: Candidate) { return b.score - a.score || a.method.localeCompare(b.method) || a.left.id.localeCompare(b.left.id) || a.right.id.localeCompare(b.right.id); }
function pairKey(left: string, right: string) { return left.localeCompare(right) <= 0 ? `${left}\u0000${right}` : `${right}\u0000${left}`; }
function identifierKey(type: StudyIdentifierType, value: string) { return `${type}\u0000${value}`; }
function values(value: string | string[] | null | undefined) { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : typeof value === "string" ? [value] : []; }
function normalizeText(value: string | null | undefined) { return (value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim(); }
function tokens(value: string) { return unique(value.split(" ").filter((token) => token.length > 1 && !STOP_WORDS.has(token))).sort(); }
function authorTokensFor(author: string) { const all = tokens(normalizeText(author)); return all.length ? [all[all.length - 1]] : []; }
function validYear(value: unknown): value is number { return typeof value === "number" && Number.isInteger(value) && value >= 1800 && value <= 2200; }
function jaccard(left: string[], right: string[]) { if (!left.length || !right.length) return 0; const a = new Set(left); const b = new Set(right); let shared = 0; for (const value of a) if (b.has(value)) shared++; return shared / new Set([...a, ...b]).size; }
function sampleSimilarity(left: number | null, right: number | null) { if (left === null || right === null) return 0; return Math.min(left, right) / Math.max(left, right); }
function round(value: number) { return value.toFixed(3); }
function unique<T>(values: T[]) { return [...new Set(values)]; }
function digest(value: unknown) { return `sha256:${createHash("sha256").update(stableJson(value), "utf8").digest("hex")}`; }
function stableJson(value: unknown): string { if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`; if (value && typeof value === "object") { const record = value as Record<string, unknown>; return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`; } return JSON.stringify(value); }
function debtOrder(a: StudyIdentityDebt, b: StudyIdentityDebt) { return a.code.localeCompare(b.code) || a.recordIds.join("\u0000").localeCompare(b.recordIds.join("\u0000")) || a.detail.localeCompare(b.detail); }
const STOP_WORDS = new Set(["a", "an", "and", "the", "of", "for", "in", "on", "to", "with", "study", "trial", "protocol", "randomized", "randomised"]);
