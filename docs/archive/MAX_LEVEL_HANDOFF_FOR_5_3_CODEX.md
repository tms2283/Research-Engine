# Max-Level Handoff For GPT-5.3 Codex

Date: 2026-05-13

This document closes the current GPT-5.5/max-thinking tasks so lower-model implementation can proceed without re-deciding core architecture, evidence semantics, or search/OmniDL boundaries.

## Completed Max-Level Decisions

### Unified Locator Boundary

Research Workbench is the locator and lightweight indexing engine. OmniDL is the heavy retrieval tool.

Workbench may:

- Search external indexes and local indexed project material.
- Return canonical target URLs, provider provenance, confidence, handler recommendation, and risk/security tags.
- Safely ingest ordinary readable web/PDF/documentation/advisory targets through existing local ingestion.

Workbench must not:

- Perform privileged access, circumvention, account-bound access, or large/binary download behavior inside the locator endpoint.
- Hide target risk from downstream callers.
- Mark a target as fetched when only search-provider metadata was retrieved.

OmniDL handoff is recommended when a location is large, binary, archive/media/dataset-like, auth-bound, download-oriented, or outside the Workbench safe text/PDF ingestion lane.

### Stable Locator Contract

The stable interop endpoint is:

```http
POST /api/search/locate
```

Locator responses must include:

- `runId`
- `url`
- `canonicalUrl`
- `sourceType`
- `provider`
- `confidence`
- `recommendedHandler`
- `locatorHints`
- `securityTags`
- `riskTags`
- `fetchCandidate`
- `accessPerformed: false`
- optional `localRefs`

Recommended handlers are fixed:

- `local_ingest`
- `omni_dl`
- `locator_only`
- `manual_review`

### Durable Search Memory

Locator runs and results are persisted in:

- `locator_runs`
- `locator_results`

Lower-model work can now add history UI, rerun buttons, export, and OmniDL queue integration against these tables without changing the schema unless a clear new requirement appears.

### Retrieval Configuration Contract

Per-project retrieval configuration is persisted in:

- `retrieval_configs`

Current contract fields:

- `lexicalWeight`
- `vectorWeight`
- `recencyWeight`
- `qualityWeight`
- `maxPassages`
- `minScore`
- `requireCitations`
- `noEvidenceBehavior`
- `embeddingProvider`
- `sourceScope`

Lower-model work may wire this deeper into UI/ranking, but should not rename these fields casually.

### Retrieval Audit Contract

Retrieval audits are persisted in:

- `retrieval_audits`

Every hybrid search records:

- query
- source scope
- retrieval config
- selected passage IDs
- scores
- reasons
- provider/model metadata where available

This is the foundation for answer-audit UI and citation-quality checks.

### Evidence And Citation Semantics

The existing contract in `docs/EVIDENCE_AND_CITATION_CONTRACT.md` remains authoritative:

- If evidence is not found, answers must say so.
- Factual paragraphs need citations or explicit inference/uncertainty labels.
- Citation handles must resolve to stored source/passage/selection records.
- Claim support status and confidence stay separate.

## GPT-5.3 Ready Work

These are now implementation tasks, not max-level decision tasks:

1. Add a Search/Locator UI surface for `POST /api/search/locate`.
2. Add locator history browsing from `GET /api/projects/:projectId/locator-runs`.
3. Add OmniDL handoff/export controls for `recommendedHandler: "omni_dl"`.
4. Expand query strategies using the public metadata locator spec in `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`.
5. Add provider-specific locator adapters only after the manual research/evaluation note in `docs/SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE.md` is completed for each candidate.
6. Wire retrieval config controls into Settings.
7. Add answer-audit UI using `GET /api/projects/:projectId/retrieval-audits`.
8. Add golden/evaluation fixtures for answerable and unanswerable retrieval cases.
9. Add citation-quality warnings in artifact and chat flows.
10. Finish release-gate browser/local-only/manual QA checks.

Detailed Search/Locator planning now lives in:

- `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`
- `docs/superpowers/plans/2026-05-13-public-metadata-locator.md`
- `docs/SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE.md`

Implementation defaults for lower-model execution now live in:

- `docs/IMPLEMENTATION_GUARDRAILS_FOR_5_3.md`

## Escalate Back To GPT-5.5 Max Only If

- A schema change would alter import/export compatibility or ID remapping.
- A new search/provider behavior could fetch target contents, use account-bound access, perform circumvention, or download in Workbench rather than handing off to a downstream tool.
- Citation/evidence semantics need a new status or looser support rule.
- A release decision changes the selected packaging path or local-only acceptance criteria.
- A provider requires ambiguous terms/robots/security policy interpretation.

## Verification Snapshot

After this max-level pass:

- `npm test` must pass.
- `npm run build` must pass.
- `npm run check:bundle` must pass before handoff.
