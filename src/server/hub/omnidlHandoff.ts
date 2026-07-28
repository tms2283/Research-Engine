import { captureViaOmniDL } from "./ingestion";

export interface OmniDLHandoffRequest {
  projectId: string;
  url: string;
  title?: string;
}

export async function handoffToOmniDL(input: OmniDLHandoffRequest) {
  const capture = await captureViaOmniDL(input.url, { titleHint: input.title });
  return {
    success: capture.success,
    url: input.url,
    title: capture.title,
    contentPreview: capture.content.slice(0, 500),
    message: capture.success
      ? "OmniDL captured content successfully. You can ingest it into the project next."
      : "OmniDL is not running or could not capture this URL. Start the daemon on port 7777 or ingest manually."
  };
}

export async function ingestFromOmniDL(input: OmniDLHandoffRequest) {
  const capture = await captureViaOmniDL(input.url, { titleHint: input.title });
  if (!capture.success || !capture.content.trim()) {
    return {
      success: false,
      message: "OmniDL capture failed. Ensure the daemon is running at OMNIDL_URL (default http://localhost:7777)."
    };
  }

  const { ingestSource } = await import("./ingestion");
  const result = await ingestSource({
    projectId: input.projectId,
    kind: "web",
    title: capture.title || input.title || input.url,
    uri: input.url,
    content: capture.content,
    trustLabel: "web_secondary",
    metadata: { capturedVia: "omnidl" }
  });

  return {
    success: true,
    message: `Ingested "${result.source.title}" from OmniDL`,
    documentId: result.document.id,
    sourceId: result.source.id
  };
}
