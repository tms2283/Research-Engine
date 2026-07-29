import { describe, expect, it, vi, afterEach } from "vitest";
import { acquireViaBroker, probeAcquisitionBroker, ACQUISITION_CONTRACT_VERSION } from "./acquisitionBroker";

describe("acquisitionBroker", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports offline honestly when the daemon cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      })
    );

    const health = await probeAcquisitionBroker();
    expect(health.contractVersion).toBe(ACQUISITION_CONTRACT_VERSION);
    expect(health.reachable).toBe(false);
    expect(health.message.toLowerCase()).toMatch(/offline|econnrefused/);

    const result = await acquireViaBroker({
      projectId: "prj_test",
      url: "https://example.com/article",
      ingestOnSuccess: false
    });
    expect(result.status).toBe("offline");
    expect(result.daemonReachable).toBe(false);
    expect(result.message).toMatch(/manual_review/i);
  });

  it("rejects invalid URLs via the contract", async () => {
    await expect(
      acquireViaBroker({ projectId: "prj_test", url: "not-a-url" })
    ).rejects.toThrow();
  });
});
