# Retrieval, Grounding, And Evaluation Design

Date: 2026-05-13

Purpose: specify the remaining Phase E work: real embeddings, citation-first enforcement, answer audit, no-evidence UX, retrieval evaluation, and citation quality warnings.

## Status

Ready for implementation planning. The stable retrieval config and audit tables already exist and should not be renamed casually.

## Goals

- Make retrieval behavior configurable, inspectable, and testable.
- Ensure generated answers and artifacts obey the evidence contract.
- Improve local-only usefulness with a real embedding path and deterministic fallback.
- Create evaluation fixtures that catch unsupported answers and weak citations.

## Current Baseline

Already implemented:

- `retrieval_configs`;
- `retrieval_audits`;
- `GET/PATCH /api/projects/:projectId/retrieval-config`;
- `GET /api/projects/:projectId/retrieval-audits`;
- hybrid lexical/vector-ish search path;
- source chat history;
- evidence/citation contract documentation.

## Locked Defaults For First Implementation Slice

- Treat the existing local OpenAI-compatible embedding path as the first real embedding implementation to finish.
- Keep `heuristic` as the always-available fallback provider.
- Do not add a vector database in this phase.
- Apply all existing retrieval config fields before adding any new retrieval settings.
- Implement answer audit as read-only UI over `retrieval_audits`.
- Do not add new claim/evidence status enums in the retrieval slice.

## Embedding Provider Contract

Embedding providers should expose:

- provider ID;
- display name;
- local-only flag;
- model name;
- vector dimension;
- max input size;
- batch support;
- configuration status;
- deterministic fallback status.

Provider choices:

- `heuristic`: always available fallback; useful for tests and offline degraded mode.
- `local_openai_compatible`: LM Studio/Ollama/OpenAI-compatible local server if configured.
- `cloud_openai_compatible`: optional user-configured provider, gated by egress policy.

In the current codebase, the first implementation pass should build on the existing embedding registry rather than inventing a second embedding subsystem.

Rules:

- local-only projects must not call cloud embedding providers;
- embedding metadata must be stored on passages;
- provider mismatch should trigger controlled re-embedding or mixed-provider ranking warnings;
- embedding failures must not prevent lexical search fallback.

## Retrieval Ranking

Use configured fields:

- `lexicalWeight`;
- `vectorWeight`;
- `recencyWeight`;
- `qualityWeight`;
- `maxPassages`;
- `minScore`;
- `sourceScope`;
- `embeddingProvider`.

Ranking output should explain:

- lexical contribution;
- vector contribution;
- source quality contribution;
- recency contribution if used;
- filter/scope reason.

## Citation-First Enforcement

For source chat and generated artifacts:

- factual paragraphs need citations or explicit inference/uncertainty labels;
- unsupported questions must return a no-evidence answer;
- citation IDs must resolve to stored source/passage/selection records;
- model output cannot invent citations;
- deterministic repair may add missing labels but must not fabricate support.

Implementation should separate:

- retrieved evidence;
- generated answer;
- citation validation;
- final response with warnings.

## No-Evidence UX

When evidence is missing, responses should:

- say the current sources do not contain enough support;
- show what was searched;
- show up to 3 near-miss passages when present;
- suggest locator/search queries;
- avoid answering from general model knowledge unless the user explicitly requests a non-grounded mode.

## Answer Audit Mode

Answer audit should display:

- original question;
- retrieval config;
- retrieved passages and scores;
- selected citations;
- unsupported or weakly supported claims;
- provider/model metadata;
- no-evidence decision if triggered;
- timestamp and run ID.

Start with read-only audit UI backed by existing retrieval audits. Add claim-level editing only in the evidence workflow slice.

The first audit UI should not create or mutate audit records. It should only render existing `retrieval_audits` plus derived warning summaries.

## Evaluation Fixtures

Create a small deterministic fixture set:

- answerable question with exact passage support;
- answerable question requiring two passages;
- unanswerable question;
- ambiguous question with weak evidence;
- citation-mismatch case;
- no-source project;
- selected-source scope case;
- low-quality extraction warning case;
- mixed recency case;
- local-only provider case.

Each fixture should assert:

- expected passage appears in top results;
- unsupported question is refused or caveated according to config;
- citation handles resolve;
- generated response does not claim unsupported facts.

## Citation Quality Warnings

Warnings should include:

- `citation_missing`;
- `citation_unresolved`;
- `weak_lexical_support`;
- `weak_semantic_support`;
- `source_low_quality`;
- `source_scope_gap`;
- `answer_no_evidence`;
- `mixed_embedding_providers`;
- `provider_egress_blocked`.

Warnings are product signals, not test failures by themselves. Tests should verify they are emitted when expected.

The first implementation pass should emit these warnings through existing response/audit payloads before adding any new warning storage table.

## UI Requirements

Future UI work should use the repo's frontend workflow from `AGENTS.md`.

Settings UI:

- retrieval weight controls;
- embedding provider selector;
- max passages and min score;
- no-evidence behavior;
- source-scope controls.

Answer UI:

- citations visible next to claims;
- no-evidence state clearly shown;
- audit drawer or panel;
- warning badges with concise explanations.

## Acceptance Criteria

- Retrieval config fields are fully applied or visibly marked as not yet active.
- Hybrid search persists audits with scoring reasons.
- Source chat and artifacts validate citation handles.
- At least 10 evaluation fixtures run in tests.
- Local-only mode works without cloud providers.
- Unsupported questions do not produce unsupported factual answers.
- `npm test`, `npm run build`, and `npm run check:bundle` pass.

## Non-Goals

- No vector database dependency until SQLite/local storage limits are proven insufficient.
- No automatic claim adjudication beyond deterministic support warnings.
- No cloud provider requirement for local-only workflows.
