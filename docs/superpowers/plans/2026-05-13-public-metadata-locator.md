# Public Metadata Locator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand the existing locator into a provider-class-aware public metadata locator while keeping `POST /api/search/locate` backward-compatible and metadata-only by default.

**Architecture:** Keep `src/server/services/locator.ts` as the facade. Add focused modules under `src/server/services/locator/` for capability registry, query planning, provider-adapter contracts, result normalization, ranking, and policy. Implement the first slice with deterministic planning and fixture adapters before any real specialized provider integration.

**Tech Stack:** TypeScript 5.9, Express 5, better-sqlite3 12, Zod 4, Vitest 4, existing React/Vite UI for later tasks.

---

## Pre-Flight Notes

Run from:

```powershell
cd "L:\Website\DATABASE\schmoco-research-engine\v2"
```

Before implementation:

```powershell
npm test
npm run build
```

Expected: both pass. If they fail before changes, record the failure and do not mix unrelated fixes into this slice.

No external repositories should be cloned in this implementation plan. Tool research is documented separately in `docs/SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE.md`.

Additional capability intake from the downloaded "Ultimate Internet Search Engine" document is recorded in:

- `docs/SEARCH_LOCATOR_CAPABILITY_INTAKE_2026-05-14.md`

Use that intake note for provider selection, manual-download candidates, and phased implementation order. Verify API availability, pricing, terms, and legal/privacy constraints from primary sources before implementing any provider listed there.

## File Structure

Create:

- `src/server/services/locator/capabilities.ts`
- `src/server/services/locator/queryPlanner.ts`
- `src/server/services/locator/providerAdapters.ts`
- `src/server/services/locator/resultNormalizer.ts`
- `src/server/services/locator/ranking.ts`
- `src/server/services/locator/policy.ts`
- `src/server/services/locator/index.ts`
- `src/server/locatorQueryPlanner.test.ts`
- `src/server/locatorPolicy.test.ts`
- `src/server/locatorCapabilities.test.ts`

Modify:

- `src/shared/types.ts`
- `src/shared/contracts.ts`
- `src/shared/contracts.test.ts`
- `src/server/services/locator.ts`
- `src/server/locator.test.ts`
- `src/server/api.integration.test.ts`
- `docs/OMNIDL_LOCATOR_INTEGRATION.md`
- `docs/TODO_PROGRESS.md`
- `Memory.md`

## Task 1: Shared Provider-Class Types

**Files:**

- Modify: `src/shared/types.ts`
- Modify: `src/shared/contracts.ts`
- Modify: `src/shared/contracts.test.ts`

- [ ] **Step 1: Write the failing contract test**

Add tests asserting the new optional fields are accepted and unknown provider classes are rejected:

```ts
import { describe, expect, it } from "vitest";
import { locateSourcesSchema, locatorProviderClassSchema } from "./contracts";

describe("locator provider class contracts", () => {
  it("accepts planned provider classes", () => {
    expect(locatorProviderClassSchema.parse("web_search")).toBe("web_search");
    expect(locatorProviderClassSchema.parse("archive_catalog")).toBe("archive_catalog");
    expect(locatorProviderClassSchema.parse("low_visibility_index")).toBe("low_visibility_index");
  });

  it("accepts optional requested provider classes on locate requests", () => {
    const parsed = locateSourcesSchema.parse({
      query: "example product manual",
      providerClasses: ["web_search", "package_catalog"],
      includeLocal: false
    });

    expect(parsed.providerClasses).toEqual(["web_search", "package_catalog"]);
  });
});
```

- [ ] **Step 2: Run the failing test**

```powershell
npm test -- src/shared/contracts.test.ts
```

Expected: fail because `locatorProviderClassSchema` and `providerClasses` do not exist.

- [ ] **Step 3: Add shared types**

Add to `src/shared/types.ts`:

```ts
export type LocatorProviderClass =
  | "web_search"
  | "public_host_metadata"
  | "certificate_catalog"
  | "url_observation_index"
  | "archive_catalog"
  | "code_repository_index"
  | "package_catalog"
  | "known_issue_catalog"
  | "knowledge_graph"
  | "local_index"
  | "low_visibility_index"
  | "exposure_metadata"
  | "reputation_metadata"
  | "infrastructure_history"
  | "public_snippet_index"
  | "archive_shadow"
  | "watchlist_delta";

export interface LocatorQueryVariant {
  strategyId: string;
  providerClass: LocatorProviderClass;
  query: string;
  reason: string;
  expectedSourceTypes?: LocateSourceType[];
  sensitivity?: "normal" | "metadata_only" | "manual_review";
}

export interface LocatorQueryPlan {
  originalQuery: string;
  variants: LocatorQueryVariant[];
  omittedProviderClasses: Array<{ providerClass: LocatorProviderClass; reason: string }>;
}
```

Extend `LocateResponse.diagnostics` with optional additive fields:

```ts
queryPlan?: LocatorQueryPlan;
providerClassCoverage?: Array<{
  providerClass: LocatorProviderClass;
  status: "planned" | "attempted" | "succeeded" | "empty" | "failed" | "skipped";
  resultCount: number;
  reason?: string;
}>;
policyNotes?: string[];
researchGaps?: string[];
```

- [ ] **Step 4: Add Zod schemas**

Add to `src/shared/contracts.ts`:

```ts
export const locatorProviderClassSchema = z.enum([
  "web_search",
  "public_host_metadata",
  "certificate_catalog",
  "url_observation_index",
  "archive_catalog",
  "code_repository_index",
  "package_catalog",
  "known_issue_catalog",
  "knowledge_graph",
  "local_index",
  "low_visibility_index",
  "exposure_metadata",
  "reputation_metadata",
  "infrastructure_history",
  "public_snippet_index",
  "archive_shadow",
  "watchlist_delta"
]);
```

Add to `locateSourcesSchema`:

```ts
providerClasses: z.array(locatorProviderClassSchema).max(20).optional()
```

- [ ] **Step 5: Verify**

```powershell
npm test -- src/shared/contracts.test.ts
npm run build
```

Expected: pass.

## Task 2: Capability Registry

**Files:**

- Create: `src/server/services/locator/capabilities.ts`
- Create: `src/server/services/locator/index.ts`
- Create: `src/server/locatorCapabilities.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
import { describe, expect, it } from "vitest";
import { listLocatorCapabilities, getLocatorCapability } from "./services/locator";

describe("locator capability registry", () => {
  it("lists all planned provider classes", () => {
    const capabilities = listLocatorCapabilities();
    expect(capabilities.map((item) => item.providerClass)).toContain("web_search");
    expect(capabilities.map((item) => item.providerClass)).toContain("archive_catalog");
    expect(capabilities.map((item) => item.providerClass)).toContain("low_visibility_index");
  });

  it("marks metadata-only classes conservatively", () => {
    expect(getLocatorCapability("reputation_metadata")?.defaultResultSensitivity).toBe("manual_review");
    expect(getLocatorCapability("archive_catalog")?.defaultResultSensitivity).toBe("metadata_only");
  });
});
```

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locatorCapabilities.test.ts
```

Expected: fail because registry exports do not exist.

- [ ] **Step 3: Implement registry**

Create `src/server/services/locator/capabilities.ts` with a typed constant registry. Include fields:

```ts
providerClass;
label;
description;
implemented: boolean;
defaultEnabled: boolean;
defaultResultSensitivity: "normal" | "metadata_only" | "manual_review";
allowedHandlers;
```

Set only currently implemented classes to `implemented: true`: `web_search`, `local_index`. Planned classes are `implemented: false`.

- [ ] **Step 4: Export through index**

Create `src/server/services/locator/index.ts` exporting all new modules as they are added.

- [ ] **Step 5: Verify**

```powershell
npm test -- src/server/locatorCapabilities.test.ts
npm run build
```

Expected: pass.

## Task 3: Query Planner

**Files:**

- Create: `src/server/services/locator/queryPlanner.ts`
- Create: `src/server/locatorQueryPlanner.test.ts`

- [ ] **Step 1: Write failing tests**

Cover:

- ordinary web query creates `general_web`;
- domain scope creates `domain_scope`;
- package-looking query creates `package_release`;
- file extension query creates `document_type`;
- requested provider classes filter the plan.

Example:

```ts
import { describe, expect, it } from "vitest";
import { buildLocatorQueryPlan } from "./services/locator";

describe("locator query planner", () => {
  it("adds document type variants for extension-like queries", () => {
    const plan = buildLocatorQueryPlan({
      query: "example product manual pdf",
      intent: "documentation_lookup",
      providerClasses: undefined,
      authorizedScope: undefined
    });

    expect(plan.variants.some((variant) => variant.strategyId === "document_type")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "web_search")).toBe(true);
  });

  it("adds scope variants for authorized domains", () => {
    const plan = buildLocatorQueryPlan({
      query: "release notes",
      intent: "general",
      providerClasses: undefined,
      authorizedScope: { domains: ["example.com"] }
    });

    expect(plan.variants.some((variant) => variant.strategyId === "domain_scope")).toBe(true);
    expect(plan.variants.map((variant) => variant.query).join(" ")).toContain("example.com");
  });

  it("honors requested provider classes", () => {
    const plan = buildLocatorQueryPlan({
      query: "left pad package",
      intent: "package_reference",
      providerClasses: ["package_catalog"],
      authorizedScope: undefined
    });

    expect(plan.variants.every((variant) => variant.providerClass === "package_catalog")).toBe(true);
  });
});
```

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locatorQueryPlanner.test.ts
```

Expected: fail because planner does not exist.

- [ ] **Step 3: Implement planner**

Implement deterministic helpers:

- `baseVariant`
- `domainScopeVariants`
- `documentTypeVariants`
- `repositoryCodeVariants`
- `packageReleaseVariants`
- `knownIssueVariants`
- `historicalVariants`
- `localProjectVariant`

Use simple string heuristics only. Do not add provider network calls.

- [ ] **Step 4: Verify**

```powershell
npm test -- src/server/locatorQueryPlanner.test.ts
npm run build
```

Expected: pass.

## Task 4: Policy Extraction

**Files:**

- Create: `src/server/services/locator/policy.ts`
- Create: `src/server/locatorPolicy.test.ts`
- Modify: `src/server/services/locator.ts`

- [ ] **Step 1: Write failing tests**

Test current behavior before moving helpers:

- readable pages -> `local_ingest`;
- archives/media/datasets -> `omni_dl`;
- metadata-only provider classes -> `locator_only` or `manual_review`;
- sensitive-looking strings -> `manual_review`;
- `accessPerformed` is never changed by policy.

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locatorPolicy.test.ts
```

Expected: fail because extracted functions do not exist.

- [ ] **Step 3: Move helper logic**

Move these helpers from `src/server/services/locator.ts` into `policy.ts`:

- `sourceTypeForUrl`
- `recommendedHandlerFor`
- `securityTagsFor`
- `riskTagsForUrl`
- `scopeTagsFor`

Rename exported functions neutrally where useful:

- `classifyLocatorSourceType`
- `recommendLocatorHandler`
- `locatorSensitivityTagsFor`
- `locatorRiskTagsForUrl`
- `locatorScopeTagsFor`

Keep wrappers or update callers so existing tests still pass.

- [ ] **Step 4: Verify**

```powershell
npm test -- src/server/locatorPolicy.test.ts src/server/locator.test.ts
npm run build
```

Expected: pass.

## Task 5: Add Planner Diagnostics To Existing Locator

**Files:**

- Modify: `src/server/services/locator.ts`
- Modify: `src/server/locator.test.ts`
- Modify: `src/server/api.integration.test.ts`

- [ ] **Step 1: Write failing tests**

Add assertions that `locateSources` returns:

- `diagnostics.queryPlan`
- `diagnostics.providerClassCoverage`
- `diagnostics.researchGaps`

For now, `web_search` and `local_index` may be marked implemented; other provider classes can appear as research gaps.

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locator.test.ts src/server/api.integration.test.ts
```

Expected: fail because diagnostics are not present.

- [ ] **Step 3: Wire planner**

In `locateSources`, build the plan after parsing. Add it to diagnostics. Do not change provider calls yet; the current discovery registry remains the only external provider path in this task.

- [ ] **Step 4: Verify**

```powershell
npm test -- src/server/locator.test.ts src/server/api.integration.test.ts
npm run build
```

Expected: pass.

## Task 6: Adapter Contract And Fixture Adapter

**Files:**

- Create: `src/server/services/locator/providerAdapters.ts`
- Create: `src/server/services/locator/resultNormalizer.ts`
- Modify: `src/server/locator.test.ts`

- [ ] **Step 1: Write failing tests**

Use a fixture adapter that returns metadata-only records and assert the normalized result:

- has provider class in `locatorHints`;
- has `accessPerformed: false`;
- defaults to `locator_only` or `manual_review`;
- records the query variant that found it.

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locator.test.ts
```

Expected: fail because adapters do not exist.

- [ ] **Step 3: Implement adapter contract**

Create:

- `LocatorProviderAdapter`
- `LocatorProviderContext`
- `LocatorAdapterResult`
- `registerLocatorAdapter`
- `listLocatorAdapters`
- `searchLocatorAdapters`

Fixture adapter should be test-only or injected through a test seam.

- [ ] **Step 4: Implement normalizer**

Map adapter results to `LocateResult` without fetching targets. Store provider-specific metadata under `locatorHints.providerMetadata`, size-limited and redacted through existing redaction helpers if available.

- [ ] **Step 5: Verify**

```powershell
npm test -- src/server/locator.test.ts
npm run build
```

Expected: pass.

## Task 7: Ranking And Dedupe Module

**Files:**

- Create: `src/server/services/locator/ranking.ts`
- Modify: `src/server/services/locator.ts`
- Modify: `src/server/locator.test.ts`

- [ ] **Step 1: Write failing tests**

Cover:

- duplicate canonical URLs merge provider hints;
- local exact matches can rank above weak external metadata;
- provider diversity is preserved when scores are close;
- result limit is honored after dedupe.

- [ ] **Step 2: Run failing tests**

```powershell
npm test -- src/server/locator.test.ts
```

Expected: fail until ranking module is wired.

- [ ] **Step 3: Move merge logic**

Move `mergeLocatorResults` into `ranking.ts`. Keep behavior compatible, then add provider-class diversity handling.

- [ ] **Step 4: Verify**

```powershell
npm test -- src/server/locator.test.ts
npm run build
```

Expected: pass.

## Task 8: Documentation Update

**Files:**

- Modify: `docs/OMNIDL_LOCATOR_INTEGRATION.md`
- Modify: `docs/TODO_PROGRESS.md`
- Modify: `Memory.md`

- [ ] **Step 1: Update integration docs**

Document:

- provider classes;
- query plan diagnostics;
- metadata-only policy;
- external tool research remains deferred.

- [ ] **Step 2: Update trackers**

Mark the spec-plan item complete only when this implementation plan exists and the future implementation tasks are represented.

- [ ] **Step 3: Verify docs links**

```powershell
rg -n "public metadata locator|queryPlan|providerClass|SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE" docs Memory.md
```

Expected: matching links and no stale references claiming implementation is already complete.

## Task 9: Final Verification

- [ ] **Step 1: Full test suite**

```powershell
npm test
```

Expected: pass.

- [ ] **Step 2: Build**

```powershell
npm run build
```

Expected: pass.

- [ ] **Step 3: Bundle budget**

```powershell
npm run check:bundle
```

Expected: pass.

## Execution Handoff

Recommended execution style: subagent-driven by task after the user approves implementation. Do not clone external repositories or add real specialized providers until the manual research note has been completed and the user approves the selected tools.

## Task 10: Capability Intake Follow-Up

**Files:**

- Read: `docs/SEARCH_LOCATOR_CAPABILITY_INTAKE_2026-05-14.md`
- Modify: `src/server/services/locator/capabilities.ts`
- Modify: provider settings/services as needed
- Modify: docs and tests for each provider slice

- [ ] **Step 1: Expand provider registry metadata**

Add placeholder provider records for the candidates identified in the intake note. Include provider class, auth type, docs URL, setup status, sensitivity, default handler, and verification status.

- [x] **Step 2: Implement low-risk public adapters first**

Start with providers that are public, metadata-only, and do not require accounts:

- [x] Wayback CDX
- [x] crt.sh
- SEC EDGAR
- USAspending.gov
- OpenCorporates
- public academic metadata APIs where keys are not required

- [ ] **Step 3: Implement API-key adapters after setup**

Only after keys/accounts are configured, add adapters for Serper, SerpAPI, DataForSEO, Shodan, Censys, SecurityTrails, HIBP, Etherscan, BlockCypher, and similar providers.

- [ ] **Step 4: Add high-risk provider gates**

Before enabling low-visibility, paste/exposure, people/social, image/face, or dark-web-index providers:

- add provider-specific policy warnings;
- require authorized scope where applicable;
- avoid raw sensitive-value storage;
- make high-risk links non-clickable unless a future spec explicitly changes that behavior;
- keep default handler as `manual_review` or `locator_only`.

- [x] **Step 5: Manual-download queue**

2026-05-14 update: after explicit user approval, shallow local reference copies were cloned into the ignored cache at `L:\Website\DATABASE\schmoco-research-engine\v2\.rcc-data\search-locator-resources`. They are for review only and have not been installed, executed, or wired into Workbench. Account/API/commercial items remain manual-only in `docs/SEARCH_LOCATOR_CAPABILITY_INTAKE_2026-05-14.md`.

- [ ] **Step 6: Local-tool adapter integration plan**

Use the downloaded local reference repos as optional external adapters, not embedded dependencies. Start with low-risk metadata-only integrations and keep higher-risk tools disabled by default.

Implementation order:

- [x] Phase T1: external adapter framework
- [x] add an `external_adapter` provider subtype and execution contract
- [x] enforce command allowlist, timeout, output size caps, and structured error mapping
- [x] normalize all tool output into locator result envelopes with provenance and risk labels

- [x] Phase T2: first integrations
- [x] SpiderFoot adapter first (metadata-only, `manual_review` default)
- [x] Crawl4AI adapter second (public-page metadata extraction only; no deep crawl profile by default)

- [x] Phase T3: conditional integrations
- [x] theHarvester and Sherlock optional adapters with authorized-scope gate checks
- [x] Recon-ng, Pastepwn, TorBot, and crypto-tracer remain disabled behind explicit policy flags until dedicated guardrail tests pass

- [x] Phase T4: test and controls
- [x] add adapter tests for timeout, malformed output, non-zero exit, and policy-denied execution
- [x] add settings/UI toggles for local-tool enablement and per-tool risk labels
- [x] document deployment prerequisites for local Python toolchains separately from Workbench core runtime
