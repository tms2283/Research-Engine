# High-Level Spec Coverage

Date: 2026-05-13

This index maps the remaining handoff checklist to the design specs and roadmap docs that should guide implementation. It is meant to prevent future workers from re-deciding settled product, architecture, evidence, and release behavior.

No external web or GitHub research was performed for this pass. The specs are based on the existing project docs, source layout, and current implementation state.

## Existing Authoritative Specs

- `docs/RESEARCH_ENGINE_ARCHITECTURE.md`: bounded contexts, service/module ownership, provider registry direction.
- `docs/PRIVACY_EGRESS_AND_SECURITY_MODEL.md`: local-first behavior, egress policy, fetch policy, secret handling.
- `docs/EVIDENCE_AND_CITATION_CONTRACT.md`: grounded answers, citations, claim support, unsupported-answer behavior.
- `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`: local-only acceptance, packaging/release gates.
- `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md`: stable locator/retrieval boundaries and 5.3-ready work list.
- `docs/IMPLEMENTATION_GUARDRAILS_FOR_5_3.md`: locked defaults for the first implementation slices so 5.3 does not have to infer scope.
- `docs/superpowers/specs/2026-05-05-max-intelligence-decision-log.md`: high-level decisions that constrain implementation.
- `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`: public metadata locator expansion.

## New Specs Added In This Pass

- `docs/superpowers/specs/2026-05-13-ingestion-format-expansion-design.md`
  - Covers Phase D additional formats, ingestion job state, re-ingestion, structured data handling, and file-specific metadata.
- `docs/superpowers/specs/2026-05-13-retrieval-grounding-evaluation-design.md`
  - Covers Phase E embeddings, citation-first enforcement, answer audit, no-evidence UX, evaluation sets, and citation quality warnings.
- `docs/superpowers/specs/2026-05-13-workbench-feature-surfaces-design.md`
  - Covers Phase F artifacts, evidence, graph, learning, and audio feature completion.
- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`
  - Covers Phase G accessibility/UX polish, Phase H golden tests, Phase I scale readiness, and Phase J release gates.
- `docs/superpowers/plans/2026-05-13-high-level-completion-roadmap.md`
  - Provides the recommended execution order across the new specs.

## Checklist Coverage

### Phase D - Discovery And Ingestion

- Search/Locator expansion: `2026-05-13-public-metadata-locator-design.md`
- Additional ingestion formats: `2026-05-13-ingestion-format-expansion-design.md`
- Job state/retry/re-ingest: `2026-05-13-ingestion-format-expansion-design.md`

### Phase E - Retrieval And Grounding

- Embeddings and retrieval config: `2026-05-13-retrieval-grounding-evaluation-design.md`
- Citation-first enforcement: `2026-05-13-retrieval-grounding-evaluation-design.md`
- Answer audit and evaluation: `2026-05-13-retrieval-grounding-evaluation-design.md`

### Phase F - Artifact/Evidence/Graph/Learning/Audio

- Artifacts: `2026-05-13-workbench-feature-surfaces-design.md`
- Evidence: `2026-05-13-workbench-feature-surfaces-design.md`
- Graph: `2026-05-13-workbench-feature-surfaces-design.md`
- Learning: `2026-05-13-workbench-feature-surfaces-design.md`
- Audio: `2026-05-13-workbench-feature-surfaces-design.md`

### Phase G/H/I/J - UX, QA, Performance, Release

- Accessibility and UI state: `2026-05-13-ux-performance-release-design.md`
- Golden-output and smoke-test strategy: `2026-05-13-ux-performance-release-design.md`
- Pagination, virtualization, and job queue: `2026-05-13-ux-performance-release-design.md`
- Final release gate: `2026-05-13-ux-performance-release-design.md`

## Escalation Rules

Escalate back to a high-reasoning design pass only if implementation uncovers:

- schema/import/export compatibility changes;
- provider or local-data egress ambiguity;
- citation/evidence semantics not covered by current contracts;
- release/packaging path changes;
- a new dependency that changes local-only behavior, licensing posture, or data handling.
