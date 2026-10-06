import { describe, expect, it, vi, afterEach } from "vitest";
import { cancelJob, enqueueAcquisitionCapture, enqueueJob, getJob, listJobs, processNextJobs } from "./jobs";
import { setupTestDb } from "../db/test-harness";
import * as acquisitionBroker from "./acquisitionBroker";

describe("background jobs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enqueues and completes embed_project jobs", async () => {
    const handle = setupTestDb();
    try {
      const job = enqueueJob(handle.projectId, "embed_project", { limit: 5 });
      expect(job.status).toBe("queued");
      const processed = await processNextJobs();
      expect(processed).toBeGreaterThanOrEqual(1);
      const completed = getJob(job.id);
      expect(completed?.status).toBe("completed");
      const jobs = listJobs(handle.projectId);
      expect(jobs.some((item) => item.id === job.id)).toBe(true);
    } finally {
      handle.cleanup();
    }
  });

  it("queues acquisition_capture jobs and stores broker result on completion", async () => {
    const handle = setupTestDb();
    try {
      vi.spyOn(acquisitionBroker, "acquireViaBroker").mockResolvedValue({
        contractVersion: 1,
        status: "offline",
        url: "https://example.com/paper",
        message: "offline for test",
        daemonReachable: false,
        latencyMs: 1,
        provenance: { capturedVia: "omnidl", reason: "user_requested", capturedAt: new Date().toISOString() }
      });
      const job = enqueueAcquisitionCapture(handle.projectId, { url: "https://example.com/paper" });
      expect(job.kind).toBe("acquisition_capture");
      await processNextJobs();
      const completed = getJob(job.id);
      expect(completed?.status).toBe("completed");
      expect((completed?.metadata.result as { status?: string } | undefined)?.status).toBe("offline");
    } finally {
      handle.cleanup();
    }
  });

  it("cancels queued acquisition jobs before they run", () => {
    const handle = setupTestDb();
    try {
      const job = enqueueAcquisitionCapture(handle.projectId, { url: "https://example.com/cancel-me" });
      const cancelled = cancelJob(job.id);
      expect(cancelled.status).toBe("cancelled");
    } finally {
      handle.cleanup();
    }
  });
});
