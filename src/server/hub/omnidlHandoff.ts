import { acquireViaBroker } from "./acquisitionBroker";

export interface OmniDLHandoffRequest {
  projectId: string;
  url: string;
  title?: string;
}

/**
 * Legacy handoff name — routes through the Acquisition Broker contract so
 * callers keep working while coverage/provenance use the versioned ABI.
 */
export async function handoffToOmniDL(input: OmniDLHandoffRequest) {
  const result = await acquireViaBroker({
    projectId: input.projectId,
    url: input.url,
    titleHint: input.title,
    reason: "user_requested",
    ingestOnSuccess: false
  });
  return {
    success: result.status === "captured" || result.status === "ingested",
    url: result.url,
    title: result.title,
    contentPreview: result.contentPreview,
    message: result.message,
    acquisition: result
  };
}

export async function ingestFromOmniDL(input: OmniDLHandoffRequest) {
  const result = await acquireViaBroker({
    projectId: input.projectId,
    url: input.url,
    titleHint: input.title,
    reason: "user_requested",
    ingestOnSuccess: true
  });
  return {
    success: result.status === "ingested",
    message: result.message,
    documentId: result.documentId,
    sourceId: result.sourceId,
    acquisition: result
  };
}
