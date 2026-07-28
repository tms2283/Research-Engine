# Public Metadata Locator Expansion Design

Date: 2026-05-13

Purpose: specify the next Search/Locator expansion without changing the settled boundary from `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md`. This spec replaces the informal "Binoculars", "Magnifying Glass", and "Night Vision" notes with neutral implementation vocabulary.

## Status

Ready for implementation planning. No external repositories were downloaded for this spec pass. External tool research is intentionally deferred to `docs/SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE.md`.

## Product Goal

Research Workbench should become the local public-metadata locator for other apps and local AI tools. Given a query, domain, product, package, repository, file name, identifier, or natural-language target, it should answer:

- where likely matching records are located;
- which public index or local source found them;
- how confident the location is;
- whether Workbench can safely ingest it as ordinary readable source material;
- whether another user-chosen tool should handle deeper retrieval;
- whether the result needs manual review before any downstream action.

The Workbench locator finds, classifies, ranks, remembers, and points. It does not perform privileged access, circumvention, account-bound access, active probing, or bulk retrieval.

## Existing Baseline

Already implemented:

- `POST /api/search/locate`
- `GET /api/projects/:projectId/locator-runs`
- durable `locator_runs` and `locator_results`
- local indexed passage lookup through `hybridSearch`
- external discovery through the current discovery registry
- normalized `LocateResult` fields including `recommendedHandler`, `riskTags`, `securityTags`, `fetchCandidate`, and `accessPerformed: false`

This expansion keeps that endpoint stable and adds strategy planning, provider classes, richer diagnostics, and safer downstream handoff metadata.

## Capability Layers

### Wide-Area Discovery

Wide-area discovery asks many kinds of public indexes where something may be located. It should prioritize coverage, provenance, and dedupe rather than trying to retrieve everything.

Provider classes:

- `web_search`: ordinary web result APIs and search connectors.
- `public_host_metadata`: public host/service metadata indexes. Adapter output is metadata-only unless an official landing page URL is returned.
- `certificate_catalog`: certificate transparency and domain-certificate catalogs.
- `url_observation_index`: public URL observation/submission search. Search existing records only by default; submitting new URLs requires a separate explicit opt-in.
- `archive_catalog`: historical web indexes and crawl catalogs.
- `code_repository_index`: repository, code, gist, issue, and release search.
- `package_catalog`: package registries, release metadata, dependency metadata.
- `known_issue_catalog`: advisories, changelogs, issue trackers, vendor notices, and other known-issue references.
- `knowledge_graph`: entity expansion from structured public knowledge graphs.
- `local_index`: already-ingested Workbench sources and passages.

### Close-Up Query Planning

Close-up planning turns a user request into provider-aware query variants. It should be deterministic, inspectable, and conservative.

Strategy packs:

- `general_web`: exact phrase, title/domain hints, and recency when requested.
- `domain_scope`: domain, subdomain, organization, and product variants.
- `document_type`: file extensions, MIME-like hints, dataset formats, PDFs, docs, spreadsheets, and archives.
- `repository_code`: repository owner/name, path, filename, symbol, language, and exact token-like text.
- `package_release`: package names, ecosystems, versions, release pages, changelogs, and registry metadata.
- `known_issue`: identifiers, vendor/product names, patch notes, changelog references, and advisory-style pages.
- `historical`: historical URLs, removed pages, first-seen/last-seen metadata, and crawl records.
- `identity_exposure_metadata`: authorized email/domain/org exposure metadata. It must not harvest raw secrets or return sensitive values.
- `entity_expansion`: aliases, official names, acquired names, product names, and related identifiers.
- `local_project`: local Workbench sources, notes, artifacts, and retrieval audits.

Each planned query must record:

- `strategyId`
- `providerClass`
- `query`
- `reason`
- optional `scope`
- optional `expectedSourceTypes`
- optional `sensitivity`

### Low-Visibility Metadata Discovery

Low-visibility discovery covers public metadata that ordinary web search often misses. These adapters must be metadata-first and manual-review friendly.

Provider classes:

- `low_visibility_index`: specialized public indexes with limited or unusual coverage.
- `exposure_metadata`: account/domain/org exposure notification metadata where the user has authorization.
- `reputation_metadata`: URL/domain/IP/hash reputation or reputation-like public metadata.
- `infrastructure_history`: passive DNS, WHOIS history, domain registration history, and similar historical metadata.
- `public_snippet_index`: public paste/snippet/code-host metadata. Do not collect raw sensitive values.
- `archive_shadow`: historical sightings, changed URLs, removed pages, and mirrored metadata.
- `watchlist_delta`: saved queries that report newly seen public results over time.

## Core Architecture

### New Modules

Add focused modules under `src/server/services/locator/`:

- `capabilities.ts`: static registry of provider classes, display labels, constraints, and default sensitivity behavior.
- `queryPlanner.ts`: converts a request into a deterministic `LocatorQueryPlan`.
- `providerAdapters.ts`: adapter interface, adapter registry, and adapter selection.
- `resultNormalizer.ts`: maps adapter records into `LocateResult` candidates.
- `ranking.ts`: scoring, dedupe, cluster, and provider-diversity logic.
- `policy.ts`: handler recommendation and sensitivity tagging rules.
- `watchlists.ts`: future saved-query delta contracts; no scheduler in the first implementation slice unless separately requested.

Keep the current `src/server/services/locator.ts` as the route-facing facade. It should call the new modules instead of growing larger.

### Query Planner Data Flow

1. Parse `locateSourcesSchema`.
2. Build a `LocatorQueryPlan` from query, mode, intent, source mode, and authorized scope.
3. Use the plan to call current discovery providers and future specialized adapters.
4. Normalize provider outputs into `LocateResult` candidates.
5. Merge with local index results.
6. Apply policy, scoring, dedupe, and result limits.
7. Persist the run and results.
8. Return diagnostics including planned strategies and provider-class coverage.

### Provider Adapter Contract

Adapters should search public indexes or local data. They should not fetch the target URL unless the provider result itself is the provider API response.

```ts
export interface LocatorProviderAdapter {
  id: string;
  displayName: string;
  providerClass: LocatorProviderClass;
  requiresKey: boolean;
  defaultEnabled: boolean;
  search(plan: LocatorQueryPlan, context: LocatorProviderContext): Promise<LocatorAdapterResult[]>;
}
```

Adapter results must include enough provenance for audit:

- provider id and provider class
- original query variant
- title
- URL or provider record ID
- description/snippet
- first-seen/last-seen if known
- confidence inputs
- source type hint
- sensitivity hints
- raw provider metadata, redacted and size-limited

### Result Policy

Recommended handlers stay fixed:

- `local_ingest`: ordinary readable web/PDF/documentation-style pages that Workbench can safely ingest through existing hardened fetch.
- `omni_dl`: large, binary, archive, media, dataset, or otherwise retrieval-heavy locations.
- `locator_only`: useful pointer or metadata-only result that Workbench should not fetch automatically.
- `manual_review`: ambiguous, account-bound, sensitive-looking, exposure-like, credential-like, or policy-sensitive result.

The first specialized-provider slice should bias toward `locator_only` and `manual_review` for metadata-only classes. It is better to point accurately than to overclaim fetchability.

### Diagnostics

Extend `LocateResponse.diagnostics` additively with optional fields:

- `queryPlan`: list of planned strategies and query variants, redacted where necessary.
- `providerClassCoverage`: provider classes attempted, skipped, succeeded, failed, and empty.
- `policyNotes`: why results were assigned to `local_ingest`, `omni_dl`, `locator_only`, or `manual_review`.
- `researchGaps`: provider classes not configured or not yet implemented.

This is additive and does not break current clients.

## Tooling And Reuse Strategy

For this app, provider APIs and small focused adapters are preferred over embedding large external tools. The first implementation should avoid adding heavy dependencies until a specific tool has been evaluated for:

- license compatibility;
- maintenance activity;
- Node/TypeScript compatibility or clean CLI boundary;
- ability to search public indexes without active target access;
- stable output format;
- no secret leakage in logs;
- clear data-retention behavior;
- deterministic testability.

If an external project is useful only as prior art, link it in docs and implement a small local adapter. If it is useful as a CLI dependency, isolate it behind a disabled-by-default adapter and never run it automatically.

## Prior Local App Review

`L:\SentinelLLM\llm_key_scanner` should be reviewed as prior art only. Useful ideas:

- query templates and target-priority heuristics;
- repository/code search vocabulary;
- confidence and entropy concepts as metadata quality signals;
- priority queues and watchlist status surfaces.

Do not port scanning behavior into Workbench. Workbench remains a locator and source indexer.

## UI Requirements

Future UI work should use the installed frontend workflow required by `AGENTS.md`.

Search/Locator UI should show:

- query box and mode/intent controls;
- provider-class toggles grouped by readable labels;
- authorized scope fields for domain/org/product/package/repository;
- result table with provider, source type, confidence, handler, and sensitivity tags;
- "copy location", "ingest when safe", and "export handoff" actions;
- history from `GET /api/projects/:projectId/locator-runs`;
- diagnostics drawer with query plan and provider-class coverage.

The UI must avoid visible instruction-heavy copy. Use concise labels, tooltips, and progressive details.

## Acceptance Criteria

- Query planning is deterministic and covered by tests.
- Provider-class registry can list implemented and planned classes.
- Current `POST /api/search/locate` remains backward-compatible.
- Results from metadata-only provider classes never set `accessPerformed` to true.
- Sensitive-looking metadata defaults to `manual_review` or `locator_only`.
- Heavy or binary-looking locations default to `omni_dl`.
- Ordinary readable web/PDF/doc pages can still be marked `local_ingest`.
- Diagnostics explain which strategies ran and which provider classes are missing.
- Locator history persists enough metadata to render useful history.
- No external tool is downloaded, installed, or run by default.

## Non-Goals

- No privileged access flows.
- No account-bound provider OAuth in this slice.
- No active probing of target hosts.
- No bulk retrieval feature in Workbench.
- No raw sensitive-value collection.
- No implicit background scheduler until watchlist behavior gets its own explicit plan.
