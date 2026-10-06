import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EXTERNAL_CAPTURE_ATTESTATION,
  createExternalComparativeCapturePack,
  sealExternalComparativeCapture,
  toComparativeSystemRun,
  validateExternalComparativeCapture,
  type ExternalComparativeCapture
} from "./externalComparativeCapture";

const sha256 = (value: string) => `sha256:${createHash("sha256").update(value).digest("hex")}`;

function capture(): ExternalComparativeCapture {
  const pack = createExternalComparativeCapturePack();
  const testCase = pack.cases[0];
  const rawOutput = "Observed product output retained in artifact 2026-08-13.";
  return sealExternalComparativeCapture({
    captureVersion: 1,
    captureId: "capture-consensus-clinical-001",
    packId: pack.id,
    packVersion: pack.version,
    packDigest: pack.digest,
    caseId: testCase.caseId,
    capturedAt: "2026-08-13T12:00:00.000Z",
    system: { systemId: "external-product", productName: "External Product", systemVersion: "2026.08", accessSurface: "web" },
    observer: { observerId: "observer-1", captureMethod: "manual", attestation: EXTERNAL_CAPTURE_ATTESTATION },
    sourceUniverse: { id: testCase.sourceUniverseId, sourceIds: [...testCase.sourceIds] },
    provenance: {
      artifactLocator: "urn:scholar:external-capture:capture-consensus-clinical-001",
      artifactDigest: sha256("screenshot-or-export-bytes"),
      rawOutput,
      rawOutputDigest: sha256(rawOutput)
    },
    output: {
      retrievedSourceIds: ["registry-primary", "trial-positive", "trial-negative", "protocol", "systematic-review"],
      attemptedSourceIds: [...testCase.sourceIds],
      inaccessibleSourceIds: [],
      failedSourceIds: [],
      claimAssessments: [{ claimId: "mortality-benefit", verdict: "contradicted", citedSourceIds: ["trial-negative"] }],
      conclusion: "mixed",
      coverageClaim: "bounded"
    }
  });
}

function reseal(record: ExternalComparativeCapture): ExternalComparativeCapture {
  const { integrityDigest: _integrityDigest, ...unsealed } = record;
  return sealExternalComparativeCapture(unsealed);
}

describe("external comparative capture pack", () => {
  it("creates a versioned finite prompt pack and converts only an observer-attested capture", () => {
    const pack = createExternalComparativeCapturePack();
    const record = capture();
    validateExternalComparativeCapture(record, pack);
    const converted = toComparativeSystemRun(record, pack);

    expect(pack.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(pack.cases).toHaveLength(3);
    expect(pack.cases[0].sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "trial-positive", content: expect.stringMatching(/decreases all-cause mortality/) }),
      expect.objectContaining({ id: "trial-negative", content: expect.stringMatching(/does not decrease/) })
    ]));
    expect(converted.status).toBe("observer_attested_not_independently_verified");
    expect(converted.run).toMatchObject({ systemId: "external-product", caseId: "clinical-conflicting-mortality" });
    expect(converted.limitations).toContain("pack_does_not_execute_or_endorse_external_systems");
  });

  it("rejects missing system identity, invalid timestamps, and missing raw evidence", () => {
    const incomplete = capture();
    incomplete.system.systemVersion = "";
    expect(() => validateExternalComparativeCapture(incomplete)).toThrow("system version is required");

    const badTime = capture();
    badTime.capturedAt = "sometime yesterday";
    expect(() => validateExternalComparativeCapture(badTime)).toThrow("Capture timestamp");

    const missingRaw = capture();
    missingRaw.provenance.rawOutput = "";
    expect(() => validateExternalComparativeCapture(missingRaw)).toThrow("raw output is required");
  });

  it("rejects tampered, unsealed, or falsely attributed capture fields", () => {
    const tampered = capture();
    tampered.output.conclusion = "supported";
    expect(() => validateExternalComparativeCapture(tampered)).toThrow("integrity digest");

    const falseAttestation = capture();
    falseAttestation.observer.attestation = "independently_verified" as typeof EXTERNAL_CAPTURE_ATTESTATION;
    expect(() => validateExternalComparativeCapture(falseAttestation)).toThrow("non-verification attestation");

    const badRawDigest = capture();
    badRawDigest.provenance.rawOutputDigest = sha256("fabricated transcript");
    expect(() => validateExternalComparativeCapture(badRawDigest)).toThrow("Raw output digest");
  });

  it("rejects fabricated source identities, claim ids, and source-universe substitutions", () => {
    const fabricatedSource = capture();
    fabricatedSource.output.retrievedSourceIds.push("invented-paper");
    const sealedFabricatedSource = reseal(fabricatedSource);
    expect(() => validateExternalComparativeCapture(sealedFabricatedSource)).toThrow("undeclared source ids");

    const fabricatedClaim = capture();
    fabricatedClaim.output.claimAssessments = [{ claimId: "invented-claim", verdict: "supported", citedSourceIds: ["trial-positive"] }];
    const sealedFabricatedClaim = reseal(fabricatedClaim);
    expect(() => validateExternalComparativeCapture(sealedFabricatedClaim)).toThrow("Unknown claim assessment");

    const swappedUniverse = capture();
    swappedUniverse.sourceUniverse.sourceIds.pop();
    const sealedSwappedUniverse = reseal(swappedUniverse);
    expect(() => validateExternalComparativeCapture(sealedSwappedUniverse)).toThrow("exactly match");
  });
});
