import { getDb, json, nowIso, parseJson } from "../db/index";
import { id, Row } from "./common";
import { embedPassagesForProject } from "./embeddings";
import { extractImageText } from "./formatExtractors";
import { recordActivity } from "./activity";

export type JobKind = "embed_project" | "image_ocr" | "acquisition_capture";
export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface BackgroundJob {
  id: string;
  projectId: string;
  kind: JobKind;
  status: JobStatus;
  metadata: Record<string, unknown>;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

let processing = false;

export function enqueueJob(projectId: string, kind: JobKind, metadata: Record<string, unknown> = {}): BackgroundJob {
  const db = getDb();
  const timestamp = nowIso();
  const jobId = id("job");
  db.prepare(`
    insert into export_jobs (id, project_id, format, status, output_path, metadata_json, created_at, updated_at)
    values (?, ?, ?, 'queued', null, ?, ?, ?)
  `).run(jobId, projectId, kind, json(metadata), timestamp, timestamp);
  return getJob(jobId)!;
}

/** Queue an OmniDL acquisition via the background processor (agent-friendly async). */
export function enqueueAcquisitionCapture(
  projectId: string,
  request: { url: string; titleHint?: string; reason?: string; ingestOnSuccess?: boolean; clientOpId?: string }
): BackgroundJob {
  return enqueueJob(projectId, "acquisition_capture", {
    url: request.url,
    titleHint: request.titleHint,
    reason: request.reason || "user_requested",
    ingestOnSuccess: request.ingestOnSuccess !== false,
    clientOpId: request.clientOpId,
    result: null
  });
}

export function cancelJob(jobId: string): BackgroundJob {
  const job = getJob(jobId);
  if (!job) throw new Error("Job not found");
  if (job.status !== "queued") {
    throw new Error(`Only queued jobs can be cancelled (current status: ${job.status})`);
  }
  getDb().prepare("update export_jobs set status = 'cancelled', updated_at = ? where id = ?").run(nowIso(), jobId);
  return getJob(jobId)!;
}

export function getJob(jobId: string): BackgroundJob | null {
  const row = getDb().prepare("select * from export_jobs where id = ?").get(jobId) as Row | undefined;
  return row ? rowJob(row) : null;
}

export function listJobs(projectId: string, limit = 20): BackgroundJob[] {
  const rows = getDb()
    .prepare("select * from export_jobs where project_id = ? order by created_at desc limit ?")
    .all(projectId, limit);
  return rows.map((row) => rowJob(row as Row));
}

export async function processNextJobs(maxJobs = 2): Promise<number> {
  if (processing) return 0;
  processing = true;
  let completed = 0;
  try {
    const db = getDb();
    const queued = db
      .prepare("select * from export_jobs where status = 'queued' order by created_at asc limit ?")
      .all(maxJobs) as Row[];

    for (const row of queued) {
      const job = rowJob(row);
      // Re-check: may have been cancelled between select and claim.
      const latest = getJob(job.id);
      if (!latest || latest.status === "cancelled") continue;
      const timestamp = nowIso();
      db.prepare("update export_jobs set status = 'running', updated_at = ? where id = ? and status = 'queued'").run(timestamp, job.id);
      const claimed = getJob(job.id);
      if (!claimed || claimed.status !== "running") continue;
      try {
        const resultMeta = await runJob(claimed);
        db.prepare("update export_jobs set status = 'completed', metadata_json = ?, updated_at = ? where id = ?")
          .run(json({ ...claimed.metadata, ...(resultMeta || {}) }), nowIso(), claimed.id);
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        db.prepare("update export_jobs set status = 'failed', metadata_json = ?, updated_at = ? where id = ?")
          .run(json({ ...claimed.metadata, error: message }), nowIso(), claimed.id);
      }
    }
  } finally {
    processing = false;
  }
  return completed;
}

async function runJob(job: BackgroundJob): Promise<Record<string, unknown> | void> {
  if (job.kind === "embed_project") {
    const limit = typeof job.metadata.limit === "number" ? job.metadata.limit : 200;
    const embedded = await embedPassagesForProject(job.projectId, limit);
    recordActivity(job.projectId, "embed_complete", `Embedded ${embedded} passages in background`, "job", job.id);
    return { embedded };
  }

  if (job.kind === "acquisition_capture") {
    const { acquireViaBroker } = await import("./acquisitionBroker");
    const result = await acquireViaBroker({
      projectId: job.projectId,
      url: String(job.metadata.url || ""),
      titleHint: typeof job.metadata.titleHint === "string" ? job.metadata.titleHint : undefined,
      reason: (job.metadata.reason as "hard_target" | "user_requested" | "locator_recommended" | "refresh") || "user_requested",
      ingestOnSuccess: job.metadata.ingestOnSuccess !== false
    });
    recordActivity(
      job.projectId,
      "acquisition_job_complete",
      `Acquisition job ${result.status}: ${result.url}`,
      "job",
      job.id,
      { status: result.status, sourceId: result.sourceId, documentId: result.documentId }
    );
    return { result };
  }

  if (job.kind === "image_ocr") {
    const sourceId = String(job.metadata.sourceId || "");
    const documentId = String(job.metadata.documentId || "");
    const payload = String(job.metadata.payload || "");
    if (!sourceId || !documentId || !payload) {
      throw new Error("image_ocr job missing sourceId, documentId, or payload");
    }

    const text = await extractImageText(payload);
    const db = getDb();
    const timestamp = nowIso();
    db.prepare("delete from passages where document_id = ?").run(documentId);
    db.prepare("delete from passage_fts where document_id = ?").run(documentId);
    db.prepare("update sources set status = 'ready', summary = ?, updated_at = ? where id = ?")
      .run(text.slice(0, 280), timestamp, sourceId);

    const passageId = id("psg");
    db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, 0, 'OCR Extract', ?, 0, ?, ?)
    `).run(
      passageId,
      job.projectId,
      sourceId,
      documentId,
      text,
      text.length,
      Math.ceil(text.length / 4)
    );
    db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `).run(passageId, job.projectId, documentId, sourceId, "OCR Extract", text);

    db.prepare("update documents set word_count = ?, quality_score = ?, extraction_method = 'image_ocr' where id = ?")
      .run(text.split(/\s+/).filter(Boolean).length, Math.min(1, text.length / 1200), documentId);

    const { embedAndStorePassage } = await import("./embeddings");
    await embedAndStorePassage(passageId, text);
    recordActivity(job.projectId, "ocr_complete", `OCR finished for source ${sourceId}`, "source", sourceId);
    return;
  }

  throw new Error(`Unknown job kind: ${job.kind}`);
}

function rowJob(row: Row): BackgroundJob {
  const r = row as Record<string, unknown>;
  const metadata = parseJson(String(r.metadata_json), {}) as Record<string, unknown>;
  const status = String(r.status) as JobStatus;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    kind: String(r.format) as JobKind,
    status,
    metadata,
    error: status === "failed" && typeof metadata.error === "string" ? metadata.error : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function startBackgroundJobProcessor(intervalMs = 3000) {
  setInterval(() => {
    void processNextJobs();
  }, intervalMs);
}
