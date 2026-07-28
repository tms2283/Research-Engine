import type { GraphNode, ProjectSnapshot } from "../../shared/types";

export function canOpenGraphNodeInReader(node: GraphNode): boolean {
  return node.kind === "document" || node.kind === "source" || node.kind === "passage";
}

export function resolveDocumentIdFromGraphNode(node: GraphNode, snapshot: ProjectSnapshot | null): string | null {
  if (!snapshot || !node.refId) return null;
  if (node.kind === "document") return node.refId;
  if (node.kind === "source") {
    return snapshot.documents.find((doc) => doc.sourceId === node.refId)?.id ?? null;
  }
  if (node.kind === "passage") {
    const documentId = typeof node.metadata.documentId === "string" ? node.metadata.documentId : null;
    if (documentId) return documentId;
  }
  return null;
}
