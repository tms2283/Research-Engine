import { describe, expect, it } from "vitest";
import { enqueueJob, getJob, listJobs, processNextJobs } from "./jobs";
import { setupTestDb } from "../db/test-harness";

describe("background jobs", () => {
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
});
