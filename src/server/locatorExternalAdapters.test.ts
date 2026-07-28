import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerEnv } from "./config";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { upsertProviderSetting } from "./hub/providers";
import {
  __setExternalToolRunnerForTests,
  runExternalToolAdapterClass
} from "./hub/locator/externalToolAdapters";
import { LocatorQueryVariant, LocatorProviderClass } from "../shared/types";

describe("locator external tool adapters", () => {
  let handle: TestDbHandle;
  const original = {
    locatorExternalToolsEnabled: providerEnv.locatorExternalToolsEnabled,
    locatorSpiderfootCmd: providerEnv.locatorSpiderfootCmd,
    locatorSpiderfootArgs: [...providerEnv.locatorSpiderfootArgs],
    locatorTheharvesterCmd: providerEnv.locatorTheharvesterCmd,
    locatorTheharvesterArgs: [...providerEnv.locatorTheharvesterArgs],
    locatorReconngCmd: providerEnv.locatorReconngCmd,
    locatorReconngArgs: [...providerEnv.locatorReconngArgs],
    locatorPastepwnCmd: providerEnv.locatorPastepwnCmd,
    locatorPastepwnArgs: [...providerEnv.locatorPastepwnArgs],
    locatorTorbotCmd: providerEnv.locatorTorbotCmd,
    locatorTorbotArgs: [...providerEnv.locatorTorbotArgs],
    locatorCryptoTracerCmd: providerEnv.locatorCryptoTracerCmd,
    locatorCryptoTracerArgs: [...providerEnv.locatorCryptoTracerArgs],
    locatorExternalToolTimeoutMs: providerEnv.locatorExternalToolTimeoutMs,
    locatorExternalToolMaxStdoutBytes: providerEnv.locatorExternalToolMaxStdoutBytes
  };

  function enableCapability(providerId: string, capabilityId: string) {
    upsertProviderSetting(handle.projectId, {
      providerId,
      capabilityId,
      enabled: true
    });
  }

  function disableCapability(providerId: string, capabilityId: string) {
    upsertProviderSetting(handle.projectId, {
      providerId,
      capabilityId,
      enabled: false
    });
  }

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    providerEnv.locatorExternalToolsEnabled = original.locatorExternalToolsEnabled;
    providerEnv.locatorSpiderfootCmd = original.locatorSpiderfootCmd;
    providerEnv.locatorSpiderfootArgs = [...original.locatorSpiderfootArgs];
    providerEnv.locatorTheharvesterCmd = original.locatorTheharvesterCmd;
    providerEnv.locatorTheharvesterArgs = [...original.locatorTheharvesterArgs];
    providerEnv.locatorReconngCmd = original.locatorReconngCmd;
    providerEnv.locatorReconngArgs = [...original.locatorReconngArgs];
    providerEnv.locatorPastepwnCmd = original.locatorPastepwnCmd;
    providerEnv.locatorPastepwnArgs = [...original.locatorPastepwnArgs];
    providerEnv.locatorTorbotCmd = original.locatorTorbotCmd;
    providerEnv.locatorTorbotArgs = [...original.locatorTorbotArgs];
    providerEnv.locatorCryptoTracerCmd = original.locatorCryptoTracerCmd;
    providerEnv.locatorCryptoTracerArgs = [...original.locatorCryptoTracerArgs];
    providerEnv.locatorExternalToolTimeoutMs = original.locatorExternalToolTimeoutMs;
    providerEnv.locatorExternalToolMaxStdoutBytes = original.locatorExternalToolMaxStdoutBytes;
    handle.cleanup();
  });

  it("normalizes JSON output from a configured SpiderFoot adapter", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorSpiderfootCmd = "spiderfoot";
    enableCapability("spiderfoot", "discovery.locator_external.spiderfoot.v1");

    __setExternalToolRunnerForTests({
      async run() {
        return {
          ok: true,
          stdout: JSON.stringify({
            results: [
              {
                title: "Example Host",
                url: "https://example.com",
                description: "SpiderFoot discovery",
                score: 0.85
              }
            ]
          }),
          stderr: "",
          timedOut: false,
          exitCode: 0
        };
      }
    });

    const variant: LocatorQueryVariant = {
      strategyId: "infrastructure_discovery",
      providerClass: "public_host_metadata",
      query: "example.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("public_host_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5
    });

    expect(run?.attempted).toBe(true);
    expect(run?.variantResults.length).toBe(1);
    expect(run?.variantResults[0]?.result.sourceId).toBe("external_spiderfoot");
    expect(run?.variantResults[0]?.result.uri).toBe("https://example.com");
  });

  it("records failure diagnostics when adapter command exits unsuccessfully", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorSpiderfootCmd = "spiderfoot";
    enableCapability("spiderfoot", "discovery.locator_external.spiderfoot.v1");

    __setExternalToolRunnerForTests({
      async run() {
        return {
          ok: false,
          stdout: "",
          stderr: "permission denied",
          timedOut: false,
          exitCode: 1
        };
      }
    });

    const variant: LocatorQueryVariant = {
      strategyId: "infrastructure_discovery",
      providerClass: "public_host_metadata",
      query: "example.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("public_host_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5
    });

    expect(run?.attempted).toBe(true);
    expect(run?.variantResults.length).toBe(0);
    expect(run?.diagnostics[0]?.providers[0]?.status).toBe("failed");
    expect(run?.diagnostics[0]?.providers[0]?.error).toContain("permission denied");
  });

  it("records timeout failures from adapter execution", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorSpiderfootCmd = "spiderfoot";
    enableCapability("spiderfoot", "discovery.locator_external.spiderfoot.v1");

    __setExternalToolRunnerForTests({
      async run() {
        return {
          ok: false,
          stdout: "",
          stderr: "",
          timedOut: true,
          exitCode: null
        };
      }
    });

    const variant: LocatorQueryVariant = {
      strategyId: "infrastructure_discovery",
      providerClass: "public_host_metadata",
      query: "example.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("public_host_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5
    });

    expect(run?.attempted).toBe(true);
    expect(run?.diagnostics[0]?.providers[0]?.status).toBe("failed");
    expect(run?.diagnostics[0]?.providers[0]?.error).toContain("external_tool_timeout");
  });

  it("treats malformed but successful output as empty", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorSpiderfootCmd = "spiderfoot";
    enableCapability("spiderfoot", "discovery.locator_external.spiderfoot.v1");

    __setExternalToolRunnerForTests({
      async run() {
        return {
          ok: true,
          stdout: "not json",
          stderr: "",
          timedOut: false,
          exitCode: 0
        };
      }
    });

    const variant: LocatorQueryVariant = {
      strategyId: "infrastructure_discovery",
      providerClass: "public_host_metadata",
      query: "example.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("public_host_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5
    });

    expect(run?.attempted).toBe(true);
    expect(run?.variantResults.length).toBe(0);
    expect(run?.diagnostics[0]?.providers[0]?.status).toBe("empty");
  });

  it("requires authorized scope for theHarvester adapter", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorTheharvesterCmd = "theharvester";
    enableCapability("theharvester", "discovery.locator_external.theharvester.v1");

    const variant: LocatorQueryVariant = {
      strategyId: "exposure_discovery",
      providerClass: "exposure_metadata",
      query: "example.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("exposure_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5,
      authorizedScope: { domains: [] }
    });

    expect(run?.attempted).toBe(false);
    expect(run?.reason).toBe("authorized_scope_required");
  });

  it("uses recon-ng when spiderfoot is disabled and recon-ng is enabled", async () => {
    providerEnv.locatorExternalToolsEnabled = true;
    providerEnv.locatorSpiderfootCmd = "spiderfoot";
    providerEnv.locatorReconngCmd = "recon-ng";
    
    disableCapability("spiderfoot", "discovery.locator_external.spiderfoot.v1");
    enableCapability("reconng", "discovery.locator_external.reconng.v1");

    __setExternalToolRunnerForTests({
      async run(cmd) {
        if (cmd === "recon-ng") {
          return {
            ok: true,
            stdout: JSON.stringify({ results: [{ title: "Recon-ng Result", url: "http://target" }] }),
            stderr: "",
            timedOut: false,
            exitCode: 0
          };
        }
        return { ok: false, stdout: "", stderr: "disabled", timedOut: false, exitCode: 1 };
      }
    });

    const variant: LocatorQueryVariant = {
      strategyId: "infrastructure_discovery",
      providerClass: "public_host_metadata",
      query: "target.com",
      reason: "test"
    };

    const run = await runExternalToolAdapterClass("public_host_metadata", [variant], {
      projectId: handle.projectId,
      maxResults: 5
    });
    expect(run?.attempted).toBe(true);
    expect(run?.variantResults[0]?.result.sourceId).toBe("external_reconng");
  });
});
