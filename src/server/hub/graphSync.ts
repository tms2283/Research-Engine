import { getDb } from "../db/index";
import { getResearchCards } from "../researchCards";
import { getProject } from "./projects";
import { ensureGraphNode, ensureGraphEdge, listGraphNodes, listGraphEdges } from "./graph";
import { cosineSimilarity } from "./embeddings";

const PASSAGES_PER_SOURCE = 8;
const MAX_SEMANTIC_EDGES = 18;

function parseEmbedding(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number) : [];
  } catch {
    return [];
  }
}

export function syncProjectGraph(projectId: string) {
  const db = getDb();
  const project = getProject(projectId);
  const projectNode = ensureGraphNode(projectId, {
    kind: "project",
    label: project.name,
    refId: projectId,
    confidence: 1,
    metadata: { syncedAt: new Date().toISOString() }
  });

  const sources = db.prepare(`
    select id, title, kind, trust_label, status, created_at
    from sources where project_id = ? order by created_at asc
  `).all(projectId) as Array<Record<string, unknown>>;

  for (const source of sources) {
    const sourceId = String(source.id);
    const sourceNode = ensureGraphNode(projectId, {
      kind: "source",
      label: String(source.title),
      refId: sourceId,
      confidence: source.status === "ready" ? 0.95 : 0.6,
      metadata: {
        kind: source.kind,
        trustLabel: source.trust_label,
        status: source.status,
        createdAt: source.created_at
      }
    });
    ensureGraphEdge(projectId, projectNode.id, sourceNode.id, "appears_in", 1, { auto: true });

    const documents = db.prepare(`
      select id, title, kind, word_count, created_at
      from documents where source_id = ? order by created_at asc
    `).all(sourceId) as Array<Record<string, unknown>>;

    for (const document of documents) {
      const documentId = String(document.id);
      const documentNode = ensureGraphNode(projectId, {
        kind: "document",
        label: String(document.title).slice(0, 64),
        refId: documentId,
        confidence: 0.9,
        metadata: {
          wordCount: document.word_count,
          kind: document.kind,
          createdAt: document.created_at
        }
      });
      ensureGraphEdge(projectId, sourceNode.id, documentNode.id, "appears_in", 1, { auto: true });

      const passages = db.prepare(`
        select id, heading, ordinal, token_estimate, embedding_json
        from passages where document_id = ?
        order by ordinal asc
        limit ?
      `).all(documentId, PASSAGES_PER_SOURCE) as Array<Record<string, unknown>>;

      for (const passage of passages) {
        const passageId = String(passage.id);
        const passageNode = ensureGraphNode(projectId, {
          kind: "passage",
          label: String(passage.heading || `Passage ${Number(passage.ordinal) + 1}`).slice(0, 56),
          refId: passageId,
          confidence: 0.85,
        metadata: {
          ordinal: passage.ordinal,
          tokenEstimate: passage.token_estimate,
          documentId
        }
        });
        ensureGraphEdge(projectId, documentNode.id, passageNode.id, "appears_in", 1, { auto: true });
      }
    }
  }

  const artifacts = db.prepare(`
    select id, title, type, created_at from artifacts where project_id = ? order by created_at desc limit 40
  `).all(projectId) as Array<Record<string, unknown>>;

  for (const artifact of artifacts) {
    const artifactNode = ensureGraphNode(projectId, {
      kind: "artifact",
      label: String(artifact.title).slice(0, 64),
      refId: String(artifact.id),
      confidence: 0.8,
      metadata: { type: artifact.type, createdAt: artifact.created_at }
    });
    ensureGraphEdge(projectId, projectNode.id, artifactNode.id, "created_from", 1, { auto: true });
  }

  const claims = db.prepare(`
    select id, claim_text, support_status, confidence, created_at
    from claims where project_id = ? order by created_at desc limit 60
  `).all(projectId) as Array<Record<string, unknown>>;

  const claimNodeByRef = new Map<string, string>();
  for (const claim of claims) {
    const claimId = String(claim.id);
    const claimNode = ensureGraphNode(projectId, {
      kind: "claim",
      label: String(claim.claim_text).slice(0, 72),
      refId: claimId,
      confidence: Number(claim.confidence || 0.5),
      metadata: {
        supportStatus: claim.support_status,
        createdAt: claim.created_at
      }
    });
    claimNodeByRef.set(claimId, claimNode.id);
    ensureGraphEdge(projectId, projectNode.id, claimNode.id, "created_from", 1, { auto: true });

    if (claim.support_status === "conflicting") {
      const citations = db.prepare(`
        select passage_id, source_id from citations where claim_id = ? limit 6
      `).all(claimId) as Array<{ passage_id: string | null; source_id: string }>;

      for (let i = 0; i < citations.length; i += 1) {
        for (let j = i + 1; j < citations.length; j += 1) {
          const left = citations[i].passage_id
            ? db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, citations[i].passage_id) as { id: string } | undefined
            : undefined;
          const right = citations[j].passage_id
            ? db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, citations[j].passage_id) as { id: string } | undefined
            : undefined;
          if (left && right) {
            ensureGraphEdge(projectId, left.id, right.id, "contradiction", 0.9, { claimId, auto: true });
          }
        }
      }
    }
  }

  const citations = db.prepare(`
    select claim_id, passage_id, source_id from citations where project_id = ? limit 120
  `).all(projectId) as Array<{ claim_id: string | null; passage_id: string | null; source_id: string }>;

  for (const citation of citations) {
    if (!citation.claim_id) continue;
    const claimNodeId = claimNodeByRef.get(citation.claim_id)
      || (db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, citation.claim_id) as { id: string } | undefined)?.id;
    if (!claimNodeId) continue;

    const targetRef = citation.passage_id || citation.source_id;
    if (!targetRef) continue;
    const targetNode = db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, targetRef) as { id: string } | undefined;
    if (targetNode) {
      ensureGraphEdge(projectId, claimNodeId, targetNode.id, "supports", 1, { auto: true });
    }
  }

  const cards = getResearchCards(projectId);
  for (const concept of cards.conceptCards.slice(0, 24)) {
    const conceptNode = ensureGraphNode(projectId, {
      kind: "concept",
      label: concept.label,
      refId: concept.conceptId,
      confidence: Math.min(1, concept.weight / 10),
      metadata: { weight: concept.weight }
    });

    for (const sourceRef of concept.sourceRefs.slice(0, 6)) {
      const sourceGraphNode = db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, sourceRef) as { id: string } | undefined;
      if (sourceGraphNode) {
        ensureGraphEdge(projectId, conceptNode.id, sourceGraphNode.id, "mentioned_with", concept.weight / 10, { auto: true });
      }
    }

    for (const passageRef of concept.passageRefs.slice(0, 4)) {
      const passageGraphNode = db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, passageRef) as { id: string } | undefined;
      if (passageGraphNode) {
        ensureGraphEdge(projectId, conceptNode.id, passageGraphNode.id, "elaboration", concept.weight / 10, { auto: true });
      }
    }
  }

  const selections = db.prepare(`
    select id, selected_text, created_at from selections where project_id = ? order by created_at desc limit 40
  `).all(projectId) as Array<Record<string, unknown>>;

  for (const selection of selections) {
    ensureGraphNode(projectId, {
      kind: "selection",
      label: String(selection.selected_text).slice(0, 48),
      refId: String(selection.id),
      confidence: 0.75,
      metadata: { createdAt: selection.created_at }
    });
  }

  const relationships = db.prepare(`
    select subject_id, object_id, relation_type, confidence
    from relationships where project_id = ? limit 80
  `).all(projectId) as Array<Record<string, unknown>>;

  for (const relationship of relationships) {
    const subjectNode = db.prepare("select id from graph_nodes where project_id = ? and (ref_id = ? or id = ?)")
      .get(projectId, relationship.subject_id, relationship.subject_id) as { id: string } | undefined;
    const objectNode = db.prepare("select id from graph_nodes where project_id = ? and (ref_id = ? or id = ?)")
      .get(projectId, relationship.object_id, relationship.object_id) as { id: string } | undefined;
    if (subjectNode && objectNode) {
      const kind = String(relationship.relation_type) as Parameters<typeof ensureGraphEdge>[3];
      ensureGraphEdge(projectId, subjectNode.id, objectNode.id, kind, Number(relationship.confidence || 0.5), { auto: true });
    }
  }

  addSemanticBridgeEdges(projectId);

  return {
    nodeCount: listGraphNodes(projectId).length,
    edgeCount: listGraphEdges(projectId).length
  };
}

function addSemanticBridgeEdges(projectId: string) {
  const db = getDb();
  const rows = db.prepare(`
    select p.id, p.source_id, p.embedding_json
    from passages p
    where p.project_id = ? and p.embedding_json is not null and length(p.embedding_json) > 4
    order by p.ordinal asc
    limit 80
  `).all(projectId) as Array<Record<string, unknown>>;

  const embedded = rows
    .map((row) => ({
      id: String((row as Record<string, unknown>).id),
      sourceId: String((row as Record<string, unknown>).source_id),
      embedding: parseEmbedding(String((row as Record<string, unknown>).embedding_json))
    }))
    .filter((item) => item.embedding.length > 0);

  const pairs: Array<{ a: string; b: string; score: number }> = [];
  for (let i = 0; i < embedded.length; i += 1) {
    for (let j = i + 1; j < embedded.length; j += 1) {
      if (embedded[i].sourceId === embedded[j].sourceId) continue;
      const similarity = cosineSimilarity(embedded[i].embedding, embedded[j].embedding);
      if (similarity >= 0.62 && similarity <= 0.88) {
        pairs.push({ a: embedded[i].id, b: embedded[j].id, score: similarity });
      }
    }
  }

  pairs.sort((left, right) => right.score - left.score);
  for (const pair of pairs.slice(0, MAX_SEMANTIC_EDGES)) {
    const nodeA = db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, pair.a) as { id: string } | undefined;
    const nodeB = db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, pair.b) as { id: string } | undefined;
    if (nodeA && nodeB) {
      ensureGraphEdge(projectId, nodeA.id, nodeB.id, "semantic_similarity", pair.score, { auto: true, bridge: true });
    }
  }
}
