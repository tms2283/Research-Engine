import { getDb, json, nowIso } from "../db/index";
import { createClaimFromSelectionSchema, updateClaimSchema } from "../../shared/contracts";
import { ClaimRecord, CitationRecord } from "../../shared/types";
import {
  id,
  rowClaim,
  rowCitation,
  Row,
  clampText
} from "./common";
import { recordActivity } from "./activity";
import { ensureGraphEdge, ensureGraphNode } from "./graph";
import { getSelection } from "./interaction";

export function listClaims(projectId: string) {
  return getDb().prepare(`
    select * from claims
    where project_id = ?
    order by created_at desc
  `).all(projectId).map((row) => rowClaim(row as Row));
}

export function listCitations(projectId: string) {
  return getDb().prepare(`
    select * from citations
    where project_id = ?
    order by created_at desc
  `).all(projectId).map((row) => rowCitation(row as Row));
}

export function getClaim(claimId: string) {
  const row = getDb().prepare("select * from claims where id = ?").get(claimId) as Row | undefined;
  if (!row) throw new Error("Claim not found");
  return rowClaim(row);
}

export function updateClaim(claimId: string, input: unknown) {
  const parsed = updateClaimSchema.parse(input);
  const current = getClaim(claimId);
  const db = getDb();
  const timestamp = nowIso();

  const next = {
    ...current,
    ...parsed,
    updatedAt: timestamp
  };

  db.prepare(`
    update claims
    set claim_text = ?, support_status = ?, trust_label = ?, confidence = ?, metadata_json = ?, updated_at = ?
    where id = ?
  `).run(
    next.claimText,
    next.supportStatus,
    next.trustLabel,
    next.confidence,
    json(next.metadataJson),
    timestamp,
    claimId
  );

  ensureGraphNode(current.projectId, {
    kind: "claim",
    label: clampText(next.claimText, 40),
    refId: claimId,
    confidence: next.confidence
  });

  recordActivity(current.projectId, "claim_updated", `Updated claim: ${clampText(next.claimText, 70)}`, "claim", claimId, {
    supportStatus: next.supportStatus,
    confidence: next.confidence
  });

  return getClaim(claimId);
}

export function createClaimFromSelection(selectionId: string, input: unknown) {
  const parsed = createClaimFromSelectionSchema.parse(input ?? {});
  const selection = getSelection(selectionId);
  const db = getDb();
  const timestamp = nowIso();
  const claimText = parsed.claimText?.trim() || selection.selectedText.trim();
  if (claimText.length < 3) {
    throw new Error("Selection text is too short to promote as a claim");
  }

  const claimId = id("clm");
  const citationId = id("cit");
  const sourceId = selection.sourceId;
  if (!sourceId) {
    throw new Error("Selection is not linked to a source — open a document passage first");
  }

  db.prepare(`
    insert into claims (
      id, project_id, artifact_id, source_id, claim_text, support_status, trust_label, confidence, metadata_json, created_at, updated_at
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    claimId,
    selection.projectId,
    null,
    sourceId,
    claimText,
    parsed.supportStatus,
    "primary_source",
    parsed.supportStatus === "supported" ? 0.85 : 0.55,
    json({ origin: "reader_selection", selectionId }),
    timestamp,
    timestamp
  );

  db.prepare(`
    insert into citations (
      id, project_id, claim_id, source_id, passage_id, selection_id, artifact_id, citation_text, metadata_json, created_at
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    citationId,
    selection.projectId,
    claimId,
    sourceId,
    selection.passageId,
    selectionId,
    null,
    clampText(selection.selectedText, 500),
    json({ promotedFrom: "reader" }),
    timestamp
  );

  const claimNode = ensureGraphNode(selection.projectId, {
    kind: "claim",
    label: clampText(claimText, 40),
    refId: claimId,
    confidence: parsed.supportStatus === "supported" ? 0.85 : 0.55
  });

  if (selection.passageId) {
    const passageNode = db.prepare("select id from graph_nodes where ref_id = ? and project_id = ?")
      .get(selection.passageId, selection.projectId) as { id: string } | undefined;
    if (passageNode) {
      ensureGraphEdge(selection.projectId, passageNode.id, claimNode.id, "supports");
    }
  }

  recordActivity(
    selection.projectId,
    "claim_created",
    `Promoted selection to evidence claim: ${clampText(claimText, 70)}`,
    "claim",
    claimId,
    { selectionId, passageId: selection.passageId, supportStatus: parsed.supportStatus }
  );

  return {
    claim: getClaim(claimId),
    citation: rowCitation(db.prepare("select * from citations where id = ?").get(citationId) as Row) as CitationRecord
  };
}
