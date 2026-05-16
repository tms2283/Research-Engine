import { getDb, json, nowIso, parseJson } from "../db/index";
import {
  generateArtifactSchema,
  listArtifactVersionsSchema
} from "../../shared/contracts";
import {
  Artifact,
  ArtifactType,
  ArtifactVersion,
  DepthMode,
  Project,
  SearchResult,
  GroundingReport,
  EgressControl
} from "../../shared/types";
import { id, rowArtifact, rowArtifactVersion, Row, clampText } from "./common";
import { getProject } from "./projects";
import { passagesForSources, hybridSearch } from "./retrieval";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  isProviderCapabilityEnabled,
  makeEgressDecision,
  redactSensitiveText,
  resolveEgressControl
} from "./egress";
import { callGemini } from "./providers";
import { validateGrounding } from "../grounding";
import { ensureGraphNode, ensureGraphEdge } from "./graph";
import { 
  getClaimEvidenceMatrixVisualSpec,
  getConceptMapVisualSpec,
  getLearningPathVisualSpec,
  getSourceComparisonVisualSpec,
  getSourceCoverageVisualSpec,
  getSourceTimelineVisualSpec,
  getVisualSpecDefinitions
} from "../visualSpecs";

export function listArtifacts(projectId: string) {
  return getDb().prepare("select id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at from artifacts where project_id = ? order by created_at desc").all(projectId).map((row) => rowArtifact(row as Row));
}

export function listArtifactVersions(artifactId: string) {
  return getDb().prepare("select id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at from artifact_versions where artifact_id = ? order by version_number desc").all(artifactId).map((row) => rowArtifactVersion(row as Row));
}

export function listArtifactVersionsForProject(projectId: string) {
  return getDb().prepare("select id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at from artifact_versions where project_id = ? order by created_at desc, version_number desc").all(projectId).map((row) => rowArtifactVersion(row as Row));
}

export function getArtifact(artifactId: string) {
  const row = getDb().prepare("select * from artifacts where id = ?").get(artifactId) as Row | undefined;
  if (!row) throw new Error("Artifact not found");
  return rowArtifact(row);
}

export async function generateArtifact(input: unknown) {
  const parsed = generateArtifactSchema.parse(input);
  const project = getProject(parsed.projectId);
  const db = getDb();
  
  let passages: SearchResult[] = [];
  if (parsed.sourceIds?.length) {
    passages = passagesForSources(parsed.projectId, parsed.sourceIds, 15);
  } else if (parsed.selectionId) {
    const { getSelection } = await import("./interaction");
    const selection = getSelection(parsed.selectionId);
    passages = await hybridSearch({ projectId: parsed.projectId, query: selection.selectedText, limit: 12 });
  } else {
    passages = await hybridSearch({ projectId: parsed.projectId, query: parsed.instructions || parsed.type, limit: 10 });
  }

  const result = await providerArtifact(project, parsed.type, passages, parsed.instructions, parsed.egress);
  const timestamp = nowIso();
  const artifactId = id("art");
  const title = parsed.title || `${parsed.type.replace(/-/g, " ")}: ${timestamp.split("T")[0]}`;

  db.prepare(`
    insert into artifacts (id, project_id, title, type, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    parsed.projectId,
    title,
    parsed.type,
    result.content,
    1,
    json({
      instructions: parsed.instructions,
      sourceIds: passages.map((p) => p.sourceId),
      egress: result.provider.egress ?? null
    }),
    json({
      grounding: result.grounding,
      isGrounded: result.grounding.isGrounded
    }),
    timestamp,
    timestamp
  );

  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("arv"),
    parsed.projectId,
    artifactId,
    1,
    result.content,
    json({ instructions: parsed.instructions }),
    json(result.provider),
    json({ passages: passages.map((p) => p.passageId) }),
    timestamp
  );

  const artifactNode = ensureGraphNode(parsed.projectId, {
    kind: "artifact",
    label: title,
    refId: artifactId,
    confidence: 0.8,
    metadata: { type: parsed.type }
  });

  // Link to used sources
  const seenSourceNodes = new Set<string>();
  for (const p of passages) {
    const sourceNode = db.prepare("select id from graph_nodes where ref_id = ?").get(p.sourceId) as { id: string } | undefined;
    if (sourceNode && !seenSourceNodes.has(sourceNode.id)) {
      ensureGraphEdge(parsed.projectId, artifactNode.id, sourceNode.id, "cites", 0.9);
      seenSourceNodes.add(sourceNode.id);
    }
  }

  // Extract and link claims if artifact has them
  if (result.grounding.unsupportedClaims.length === 0) {
    const claims = result.content.split(/[.!?]/).filter(s => s.length > 30).slice(0, 5);
    for (const claim of claims) {
      const claimId = id("clm");
      const claimNode = ensureGraphNode(parsed.projectId, {
        kind: "claim",
        label: clampText(claim, 90),
        refId: claimId,
        confidence: 0.55,
        metadata: { artifactId }
      });
      ensureGraphEdge(parsed.projectId, artifactNode.id, claimNode.id, "related", 0.75, { artifactId, claimId });
      
      const passage = passages[0];
      if (passage) {
        const passageNode = ensureGraphNode(parsed.projectId, {
          kind: "passage",
          label: `${passage.title} p.${passage.passageId.slice(-4)}`,
          refId: passage.passageId,
          confidence: 0.65,
          metadata: {}
        });
        ensureGraphEdge(parsed.projectId, claimNode.id, passageNode.id, "supports", 0.8);
      }
    }
  }

  return { artifact: getArtifact(artifactId), version: listArtifactVersions(artifactId)[0] };
}

async function providerArtifact(
  project: Project,
  type: ArtifactType,
  passages: SearchResult[],
  instructions: string | undefined,
  egressInput?: EgressControl
) {
  const control = resolveEgressControl(egressInput);
  const sourceList = passages
    .map((item, index) => {
      const content = control.redaction === "mask_sensitive" ? redactSensitiveText(item.content) : item.content;
      return `[S${index + 1}] ${item.title}: ${clampText(content, 600)}`;
    })
    .join("\n");
  
  const prompt = [
    `STRICT GROUNDING PROTOCOL: Generate a ${type} artifact.`,
    "CITATION RULES:",
    "1. Every substantive claim must end with a citation like [S1], [S2] etc.",
    "2. Use only the provided notebook sources.",
    "3. Format clearly for display in a research workbench.",
    "",
    instructions ? `Special instructions: ${instructions}` : "",
    sourceList ? `Sources:\n${sourceList}` : "No sources provided.",
    "Return only the grounded artifact content."
  ].filter(Boolean).join("\n\n");

  const egress = makeEgressDecision(
    project,
    "gemini",
    "generation.gemini.artifact_builder.v1",
    "generativelanguage.googleapis.com",
    passages.map((item) => item.sourceId),
    passages.map((item) => item.passageId),
    approximateBytesForPrompt([prompt, sourceList])
  );

  const geminiEnabled = isProviderCapabilityEnabled("gemini", "generation.gemini.artifact_builder.v1");

  if (geminiEnabled && canUseProviderEgress(egress, control)) {
    const gemini = await callGemini(prompt, { temperature: 0.3, maxOutputTokens: 2500 });
    if (gemini) {
      const grounding = validateGrounding(gemini, passages);
      return {
        content: gemini,
        provider: { provider: "gemini", model: "gemini-2.5-flash", egress },
        grounding
      };
    }
  }

  const fallback = `# local ${type} placeholder\n\nGenerated from ${passages.length} sources.\n\nAdd a model provider key to generate rich synthesis.`;
  return {
    content: fallback,
    provider: { provider: "local-fallback", model: "deterministic-template", egress },
    grounding: validateGrounding(fallback, passages)
  };
}
