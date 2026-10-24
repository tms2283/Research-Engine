import { getDb, json, nowIso, parseJson } from "../db/index";
import {
  Artifact,
  ArtifactType,
  ArtifactVersion,
  Passage,
  SearchResult
} from "../../shared/types";
import { id, Row, clampText } from "./common";
import { generateArtifactSchema } from "../../shared/contracts";
import { passagesForSources, hybridSearch } from "./retrieval";
import { getResearchCards } from "../researchCards";
import { isProviderCapabilityEnabled } from "./providers";
import { callCognition } from "./cognition";
import { validateGrounding } from "../grounding";
import { getArtifactTemplate, listArtifactTemplates } from "./artifactTemplates";
import { getProject } from "./projects";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  providerEgressDenialReason,
  resolveEgressControl
} from "./egress";

export { listArtifactTemplates };

export function listArtifacts(projectId: string): Artifact[] {
  const db = getDb();
  const rows = db.prepare("select * from artifacts where project_id = ? order by updated_at desc").all(projectId);
  return rows.map((row) => rowArtifact(row as Row));
}

export function getArtifact(artifactId: string): Artifact {
  const row = getDb().prepare("select * from artifacts where id = ?").get(artifactId) as Row | undefined;
  if (!row) throw new Error("Artifact not found");
  return rowArtifact(row);
}

export function getArtifactVersions(artifactId: string): ArtifactVersion[] {
  const rows = getDb().prepare("select * from artifact_versions where artifact_id = ? order by version_number desc").all(artifactId);
  return rows.map((row) => rowArtifactVersion(row as Row));
}

export async function generateArtifact(input: unknown) {
  const parsed = generateArtifactSchema.parse(input);
  const db = getDb();
  const cards = getResearchCards(parsed.projectId);
  let passages: Passage[] = [];
  let selectedText = "";

  if (parsed.selectionId) {
    const row = db.prepare("select * from passages where id = (select passage_id from selections where id = ?)").get(parsed.selectionId) as Row | undefined;
    if (row) {
      const passage = rowPassage(row);
      passages.push(passage);
      selectedText = passage.content;
    }
  } else if (parsed.sourceIds && parsed.sourceIds.length > 0) {
    passages = await passagesForSources(parsed.projectId, parsed.sourceIds);
  } else {
    const results = await hybridSearch({
      projectId: parsed.projectId,
      query: parsed.instructions || "General research summary",
      limit: 15
    });
    const passageIds = results.map((r) => r.passageId);
    if (passageIds.length > 0) {
      const placeholders = passageIds.map(() => "?").join(",");
      passages = db.prepare(`select * from passages where id in (${placeholders})`).all(...passageIds).map((r) => rowPassage(r as Row));
    }
  }

  if (passages.length === 0) {
    const anyPassages = db.prepare("select * from passages where project_id = ? order by ordinal asc limit 15")
      .all(parsed.projectId)
      .map((r) => rowPassage(r as Row));
    if (anyPassages.length === 0) {
      throw new Error("No evidence found in project sources. Add and ingest sources before generating artifacts.");
    }
    passages = anyPassages;
  }

  const passageIds = new Set(passages.map((p) => p.id));
  const sourceIds = new Set(passages.map((p) => p.sourceId));
  const sourceCardIds = cards.sourceCards.filter((card) => sourceIds.has(card.sourceId)).map((card) => card.sourceId);
  const passageCardIds = cards.passageCards.filter((card) => passageIds.has(card.passageId)).map((card) => card.passageId);

  const template = parsed.templateId ? getArtifactTemplate(String(parsed.templateId)) : undefined;
  const effectiveInstructions = parsed.instructions || template?.defaultInstructions;

  const promptJson = {
    type: parsed.type,
    instructions: effectiveInstructions ?? null,
    templateId: template?.id ?? null,
    templateVersion: template?.version ?? null,
    cardSetVersion: cards.cardSetVersion,
    cardContext: {
      sourceCardCount: sourceCardIds.length,
      passageCardCount: passageCardIds.length
    }
  };
  const sourceCoverageJson = {
    sourceCardIds,
    passageCardIds,
    passageIds: passages.map((p) => p.id),
    sourceIds: [...sourceIds],
    citationRefs: passages.map((passage, index) => ({
      index: index + 1,
      passageId: passage.id,
      sourceId: passage.sourceId,
      documentId: passage.documentId
    }))
  };

  const searchResults: SearchResult[] = passages.map((p) => ({
    passageId: p.id,
    documentId: p.documentId,
    sourceId: p.sourceId,
    title: p.heading || "Passage",
    content: p.content,
    score: 1,
    reason: "lexical"
  }));

  const title = parsed.title || template?.label || artifactTitle(parsed.type);
  const project = getProject(parsed.projectId);
  const control = resolveEgressControl(parsed.egress);
  const geminiEnabled = isProviderCapabilityEnabled(
    parsed.projectId,
    "gemini",
    "generation.gemini.artifact_builder.v1"
  );

  let content = "";
  let providerJson: Record<string, unknown> = { provider: "local-fallback", fallbackUsed: true };

  if (geminiEnabled) {
    const prompt = buildArtifactPrompt(parsed.type, title, selectedText, searchResults, effectiveInstructions);
    const decision = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      [...sourceIds],
      [...passageIds],
      approximateBytesForPrompt([prompt]),
      control
    );
    const allowed = canUseProviderEgress(decision, control);
    const generation = allowed
      ? await callCognition(
          prepareTextForEgress(prompt, control),
          { temperature: 0.28, maxOutputTokens: 1400 },
          { allowed: true, remoteAllowed: decision.externalAllowed, externalRedaction: control.redaction }
        )
      : null;
    if (generation?.text) {
      content = generation.text;
      providerJson = { provider: generation.provider, model: generation.model, fallbackUsed: false };
    } else if (!allowed) {
      providerJson = {
        provider: "local-fallback",
        requestedProvider: "gemini",
        fallbackUsed: true,
        egressBlocked: true,
        reason: providerEgressDenialReason(decision, control)
      };
    }
  }

  if (!content) {
    content = artifactContent(parsed.type, title, selectedText, searchResults, effectiveInstructions);
  }

  const qualityGate = buildArtifactQualityGate(content, searchResults, sourceCoverageJson);
  const trustSummary = {
    provider: providerJson.provider,
    ...qualityGate
  };

  const artifactId = id("art");
  const timestamp = nowIso();
  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(artifactId, parsed.projectId, parsed.type, title, content, 1, json({
    templateId: template?.id ?? null,
    templateVersion: template?.version ?? null
  }), json(trustSummary), timestamp, timestamp);

  const versionId = id("arv");
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    versionId,
    parsed.projectId,
    artifactId,
    1,
    content,
    json(promptJson),
    json(providerJson),
    json(sourceCoverageJson),
    timestamp
  );

  return { artifact: getArtifact(artifactId), version: getArtifactVersions(artifactId)[0] };
}

export async function regenerateArtifact(artifactId: string) {
  const artifact = getArtifact(artifactId);
  const versions = getArtifactVersions(artifactId);
  const latest = versions[0];
  const promptJson = (latest?.promptJson ?? {}) as Record<string, unknown>;
  const coverage = (latest?.sourceCoverageJson ?? {}) as Record<string, unknown>;
  const metadata = artifact.metadataJson as Record<string, unknown>;
  return generateArtifact({
    projectId: artifact.projectId,
    type: artifact.type,
    title: artifact.title,
    instructions: typeof promptJson.instructions === "string" ? promptJson.instructions : undefined,
    templateId: typeof metadata.templateId === "string" ? metadata.templateId : typeof promptJson.templateId === "string" ? promptJson.templateId : undefined,
    sourceIds: Array.isArray(coverage.sourceIds) ? coverage.sourceIds as string[] : undefined
  });
}

export function promoteArtifactVersion(artifactId: string, versionId: string) {
  const db = getDb();
  const artifact = getArtifact(artifactId);
  const version = db.prepare("select * from artifact_versions where id = ? and artifact_id = ?").get(versionId, artifactId) as Row | undefined;
  if (!version) throw new Error("Artifact version not found");
  const parsed = rowArtifactVersion(version);
  const timestamp = nowIso();
  db.prepare(`
    update artifacts
    set content = ?, current_version = ?, updated_at = ?
    where id = ?
  `).run(parsed.content, parsed.versionNumber, timestamp, artifactId);
  return { artifact: getArtifact(artifactId), version: parsed };
}

function buildArtifactQualityGate(
  content: string,
  passages: SearchResult[],
  coverage: { sourceIds?: string[]; passageIds?: string[] }
) {
  const grounding = validateGrounding(content, passages);
  const sourceCount = coverage.sourceIds?.length ?? 0;
  const passageCount = coverage.passageIds?.length ?? passages.length;
  const warnings: string[] = [];
  if (grounding.score < 0.5) warnings.push("low_grounding");
  if (grounding.totalCitations === 0) warnings.push("no_citations");
  if (passageCount === 0) warnings.push("no_evidence");
  if (grounding.unsupportedClaims.length > 0) warnings.push("unsupported_claims");

  return {
    groundingScore: grounding.score,
    citationCount: grounding.totalCitations,
    sourceCoverageCount: sourceCount,
    passageCoverageCount: passageCount,
    passed: grounding.score >= 0.5 && passageCount > 0 && grounding.invalidCitations.length === 0,
    warnings
  };
}

function buildArtifactPrompt(
  type: ArtifactType,
  title: string,
  selectedText: string,
  passages: SearchResult[],
  instructions?: string
): string {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 700)}`).join("\n\n");
  return [
    `Create a ${type} artifact titled "${title}" for Research Command Center.`,
    "Use only the notebook sources below. Keep citations inline as [S1], [S2], etc.",
    selectedText ? `Selected span:\n${selectedText}` : "",
    instructions ? `User instructions:\n${instructions}` : "",
    sourceRefs ? `Notebook sources:\n${sourceRefs}` : "Notebook sources: none",
    "Return Markdown only."
  ].filter(Boolean).join("\n\n");
}

function artifactTitle(type: ArtifactType) {
  return type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
}

function artifactContent(type: ArtifactType, title: string, selectedText: string, passages: SearchResult[], instructions?: string) {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 420)}`).join("\n\n");
  const seed = selectedText ? `\n\n## Selected Span\n\n${selectedText}` : "";
  const instructionBlock = instructions ? `\n\n## Instructions\n\n${instructions}` : "";
  return `# ${title}\n\nLocal fallback ${type} generated from ${passages.length} notebook passage(s).${seed}${instructionBlock}\n\n## Sources\n\n${sourceRefs || "_No passages available._"}`;
}

function rowArtifact(row: Row): Artifact {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    type: String(r.type) as ArtifactType,
    title: String(r.title),
    content: String(r.content),
    currentVersion: Number(r.current_version),
    metadataJson: parseJson(String(r.metadata_json), {}),
    trustSummaryJson: parseJson(String(r.trust_summary_json), {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

function rowArtifactVersion(row: Row): ArtifactVersion {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    artifactId: String(r.artifact_id),
    versionNumber: Number(r.version_number),
    content: String(r.content),
    promptJson: parseJson(String(r.prompt_json), {}),
    providerJson: parseJson(String(r.provider_json), {}),
    sourceCoverageJson: parseJson(String(r.source_coverage_json), {}),
    createdAt: String(r.created_at)
  };
}

function rowPassage(row: Row): Passage {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    sourceId: String(r.source_id),
    documentId: String(r.document_id),
    sectionId: r.section_id ? String(r.section_id) : null,
    ordinal: Number(r.ordinal),
    heading: r.heading ? String(r.heading) : null,
    content: String(r.content),
    charStart: Number(r.char_start),
    charEnd: Number(r.char_end),
    tokenEstimate: Number(r.token_estimate)
  };
}
