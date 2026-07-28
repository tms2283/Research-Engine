# Workbench Feature Surfaces Design

Date: 2026-05-13

Purpose: specify the remaining Phase F product surfaces: artifacts, evidence, graph, learning, and audio.

## Status

Ready for implementation planning. This spec assumes the evidence/citation contract remains authoritative.

## Shared Design Principles

- All generated or derived outputs must preserve source trails.
- User edits should create versions or audit events when they change meaning.
- The UI should favor compact work surfaces, not marketing-style pages.
- Local-only mode must remain useful through deterministic templates and script-only fallbacks.
- Do not add new provider calls without egress policy coverage.

## Locked Defaults For First Implementation Slice

- Artifact improvements come first and should reuse existing `artifact_versions`.
- Evidence work should start as review/presentation tooling before adding complex editing workflows.
- Graph work should start with search/filter/layout persistence/export before merge-heavy editing.
- Learning work should optimize for source-grounded structure, not novelty.
- Audio work must keep script-only fallback as the guaranteed baseline.

## Artifact Surface

### Goals

- Make artifacts reusable, editable, comparable, and evidence-aware.
- Support templates for common research outputs.
- Show source coverage before and after generation.

### Required Features

- reusable templates:
  - briefing;
  - report;
  - FAQ;
  - comparison;
  - timeline;
  - glossary;
  - claim-evidence tree;
  - study guide;
- source coverage panel;
- regenerate action;
- compare versions;
- promote version;
- artifact quality checks;
- prompt/template library.

First slice minimum:

- reusable template picker;
- source coverage panel;
- regenerate button;
- compare current vs prior version;
- promote selected prior version to current.

### Versioning

Every generated or edited artifact version should store:

- content;
- prompt/template metadata;
- provider metadata;
- source coverage;
- citation validation summary;
- created timestamp.

### Acceptance Criteria

- Artifact version list is usable without reading raw JSON.
- Regenerate does not overwrite the current version.
- Citation warnings are visible.
- Templates can run with local fallback content.

## Evidence Surface

### Goals

- Turn sources into inspectable claims, evidence rows, conflicts, and gaps.
- Support review workflows without pretending model output is final truth.

### Required Features

- screening/review workflow;
- extraction/evidence tables;
- claim challenge/rebuttal flow;
- conflicting support handling;
- evidence export and reproducibility trail.

First slice minimum:

- evidence table view;
- support/conflict badges;
- export with source/passages;
- review state display.
- no claim-level freeform editing beyond existing status controls.

### Data Semantics

Keep distinct:

- claim text;
- cited evidence;
- support status;
- confidence;
- reviewer decision;
- model/provider suggestion;
- unresolved gap.

### Acceptance Criteria

- A claim can be marked supported, weak, unsupported, conflicting, or needs verification.
- Evidence rows link to source/passages.
- Export includes enough provenance to reproduce the review.

## Graph Surface

### Goals

- Make the graph useful for navigation and sensemaking, not only visualization.

### Required Features

- richer model controls;
- expansion/filter/search/edit;
- layout persistence;
- export;
- node merge/rename where safe;
- graph edges backed by evidence metadata when source refs exist; otherwise clearly marked as derived.

First slice minimum:

- search;
- filter;
- layout persistence;
- export.

### Acceptance Criteria

- Layout persists per project.
- Search can locate nodes.
- Expanding from a source/claim/artifact creates predictable graph context.
- Graph export includes nodes, edges, weights, and evidence metadata.

## Learning Surface

### Goals

- Turn source-grounded material into study outputs while preserving evidence trails.

### Required Features

- improved flashcards;
- improved quiz items;
- study guide quality checks;
- timeline maturity;
- mind map maturity;
- spaced-review metadata where feasible.

First slice minimum:

- improve flashcard and quiz structure;
- preserve citations/source refs;
- keep timeline and mind map outputs navigable.

### Acceptance Criteria

- Learning items cite source material or clearly mark inference.
- Quiz answers include explanation and source trail.
- Timeline items preserve dates and source refs.
- Mind map nodes link back to concepts/sources when source refs exist.

## Audio Surface

### Goals

- Make audio useful in local-only mode and richer when a provider is configured.

### Required Features

- audio settings UX;
- audio metadata persistence;
- stronger playback UX;
- local script-only fallback;
- provider-generated audio when configured and approved.

First slice minimum:

- audio settings display;
- script metadata persistence;
- playback improvements for existing audio/script artifacts;
- local script-only fallback.

### Acceptance Criteria

- Script generation works without a cloud provider.
- Audio generation is clearly optional.
- Audio metadata records provider/model/voice settings.
- Playback state is understandable and resilient.

## Cross-Surface QA

Each surface needs:

- empty state;
- loading state;
- error state;
- local-only behavior;
- source/citation trail;
- route/service tests for APIs;
- browser smoke test if UI changes.

## Non-Goals

- No multi-user collaboration.
- No real-time sync.
- No external publishing workflow in this phase.
- No claim that learning/audio outputs are authoritative without citations.
