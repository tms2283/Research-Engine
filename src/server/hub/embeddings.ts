import { getDb, json } from "../db/index";
import { embeddingRegistry, type EmbeddingResult } from "./embeddingRegistry";
import { providerEnv } from "../config";
import { Row } from "./common";
import { getProject } from "./projects";
import { canUseProviderEgress, isProviderCapabilityEnabled, makeEgressDecision, resolveEgressControl } from "./egress";

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export const GEMINI_EMBEDDING_CAPABILITY = "embedding.gemini.passage.v1";

function embeddingTarget(providerId: string): { capabilityId: string; host: string } {
  if (providerId === "lm-studio") {
    return { capabilityId: "embedding.lm-studio.passage.v1", host: "localhost" };
  }
  return { capabilityId: GEMINI_EMBEDDING_CAPABILITY, host: "generativelanguage.googleapis.com" };
}

export async function embedAndStorePassage(
  passageId: string,
  text: string,
  options?: {
    approved?: boolean;
    embed?: (providerId: string, value: string) => Promise<EmbeddingResult>;
  }
) {
  const row = getDb().prepare("select project_id from passages where id = ?").get(passageId) as Row | undefined;
  if (!row) throw new Error("Passage not found");
  const projectId = String(row.project_id);
  const requested = embeddingRegistry.activeProvider.id || "heuristic";
  const approved = options?.approved === true;
  const embed = options?.embed ?? ((providerId: string, value: string) => embeddingRegistry.embedWithProvider(providerId, value));
  const slice = text.slice(0, 8000);
  const bytes = Buffer.byteLength(slice, "utf8");

  const store = (result: EmbeddingResult, model: string, provider: string) => {
    getDb().prepare(`
      update passages
      set embedding_json = ?, embedding_model = ?, embedding_provider = ?
      where id = ?
    `).run(json(result.embedding), model, provider, passageId);
    return { ...result, model, provider };
  };

  if (!requested || requested === "heuristic") {
    const local = await embed("heuristic", slice);
    return store(local, "heuristic", "heuristic");
  }

  const project = getProject(projectId);
  const target = embeddingTarget(requested);
  const effective = embeddingProviderForProject(projectId, requested, approved);
  const capabilityOn = isProviderCapabilityEnabled(projectId, requested, target.capabilityId);
  const policyAllows = effective !== "heuristic" && capabilityOn && approved;

  if (!policyAllows) {
    makeEgressDecision(
      project,
      requested,
      target.capabilityId,
      target.host,
      [],
      [passageId],
      bytes,
      resolveEgressControl({ approved: false, redaction: "none" })
    );
    const local = await embed("heuristic", slice);
    return store(local, "heuristic", "heuristic");
  }

  const remote = await embed(effective, slice);
  const ran = remote.provider === effective && remote.model !== "heuristic" && remote.model.trim().length > 0;
  const control = resolveEgressControl({ approved: ran, redaction: "none" });
  const decision = makeEgressDecision(project, requested, target.capabilityId, target.host, [], [passageId], bytes, control);
  if (!ran || !canUseProviderEgress(decision, control)) {
    const local = await embed("heuristic", slice);
    return store(local, "heuristic", "heuristic");
  }
  return store(remote, remote.model, remote.provider);
}

export function embeddingProviderForProject(
  projectId: string,
  requestedProviderId?: string,
  approved = false
): string {
  const requested = requestedProviderId || embeddingRegistry.activeProvider.id;
  if (!requested || requested === "heuristic") return "heuristic";
  if (!approved) return "heuristic";
  const project = getProject(projectId);
  if (project.egressMode !== "allow_configured_providers") return "heuristic";
  return requested;
}

export async function embedPassagesForProject(projectId: string, limit = 200) {
  const db = getDb();
  const rows = db.prepare(`
    select id, content from passages
    where project_id = ? and (embedding_json is null or embedding_json = '[]' or embedding_json = 'null')
    order by ordinal asc
    limit ?
  `).all(projectId, limit) as Row[];

  for (const row of rows) {
    await embedAndStorePassage(String(row.id), String(row.content));
  }
  return rows.length;
}

export async function bootstrapEmbeddingProvider() {
  if (providerEnv.geminiApiKey) {
    try {
      await embeddingRegistry.activateAndProbe("gemini", "bootstrap");
      return "gemini";
    } catch {
      // fall through
    }
  }
  try {
    const response = await fetch("http://localhost:1234/v1/models", { signal: AbortSignal.timeout(2000) });
    if (response.ok) {
      await embeddingRegistry.activateAndProbe("lm-studio", "bootstrap");
      return "lm-studio";
    }
  } catch {
    // fall through
  }
  embeddingRegistry.setActiveProvider("heuristic");
  return "heuristic";
}

export async function vectorSearchPassages(
  projectId: string,
  query: string,
  limit: number,
  providerId?: string
): Promise<Array<{ passageId: string; documentId: string; sourceId: string; title: string; content: string; score: number }>> {
  const effectiveProviderId = embeddingProviderForProject(projectId, providerId);
  const queryEmbed = await embeddingRegistry.embedWithProvider(effectiveProviderId, query.slice(0, 8000));
  const active = queryEmbed.provider;
  const rows = getDb().prepare(`
    select p.id, p.document_id, p.source_id, p.content, p.heading, p.embedding_json, p.embedding_provider, d.title as document_title
    from passages p
    left join documents d on d.id = p.document_id
    where p.project_id = ? and p.embedding_json is not null and p.embedding_json != '[]'
  `).all(projectId) as Row[];

  const scored = rows
    .map((row) => {
      const embedding = JSON.parse(String(row.embedding_json || "[]")) as number[];
      const rowProvider = String(row.embedding_provider || "");
      if (rowProvider && rowProvider !== queryEmbed.provider && rowProvider !== active) {
        return null;
      }
      if (embedding.length !== queryEmbed.embedding.length) return null;
      const score = cosineSimilarity(queryEmbed.embedding, embedding);
      return {
        passageId: String(row.id),
        documentId: String(row.document_id),
        sourceId: String(row.source_id),
        title: String(row.heading || row.document_title || "Passage"),
        content: String(row.content),
        score
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}
