# Thinking Methods Substrate — Design Note

**Date:** 2026-08-08  
**Scope:** Track A Scholar delivery; extractable contracts for WEAVER later  
**Plan:** Thinking Methods Substrate (GOAT)

## Laws (non-negotiable)

1. Never default to single-pass RAG chat for breakthrough work — always run ≥1 topology move and ≥1 adversarial move.
2. Methods are first-class objects (`MethodDescriptor`: id, kind, category, inputs/outputs, cost hints, falsifiability).
3. Every insight carries **method provenance** (which pathway, which passages, what would falsify it).
4. Deterministic detectors before LLM theater — structural gaps/bridges are computed; LLMs interpret.
5. Refuse ungrounded “breakthroughs” (novelty without citations is noise).
6. Ablation survival — if removing a method does not change outcomes, kill the method or the claim.

## Architecture

- **A (substrate):** `src/server/hub/thinking/` with MethodRun ledger + HTTP/agent tools.
- **B (first client):** Scholar Insight Lab “Breakthrough Mode.”
- **C (destiny):** same MethodRun API becomes WEAVER reasoning pages later — no dual catalog.

## MethodDescriptor schema

```ts
kind: "prompt" | "topology" | "protocol"
category: "logic" | "systems" | "creative" | "adversarial" | "interdisciplinary" | "topology"
```

- `prompt` — lifted from `synthesisFrameworks` (directive + output sections).
- `topology` — deterministic graph metrics (gaps, bridges, communities).
- `protocol` — multi-pass packs (e.g. red_team → steel_man; Breakthrough Mode composer).

## Breakthrough Mode pipeline (fixed)

1. Topology → top structural gaps / bridges  
2. Diverse passages across communities  
3. Prompt pack: `serendipity_scan` → `analogical_bridge` → `breakthrough_lens`  
4. Adversarial: `red_team` → `steel_man` on top hypothesis  
5. Breakthrough Report + MethodRun ledger row  

## Persistence

`method_runs` table (schema v9): id, project_id, methods_json, inputs_json, outputs_json, passage_ids_json, insight_report_id, created_at.

## Non-goals (this slice)

Full WEAVER OS, CECA/OWM adapters, central Postgres KG, Concierge rewrite.
