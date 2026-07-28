# DOMINATE-RESEARCH-UI — Concierge Surface

**Date:** 2026-07-28
**Status:** Design spec (pre-code). Implements Tier A2 of `docs/superpowers/plans/2026-07-28-ultimate-research-app-workover.md`.
**Depends on:** Tier A1 `CognitionProvider` interface (must land first).

## Epistemic job

The Concierge owns **intent translation**: turning a natural-language request ("Tell me about X", "Show me how Y compares to Z", "What am I missing on W?") into the right sequence of *existing* Scholar operations, then presenting a grounded, provenance-carrying answer with one-tap routes into the specialist surfaces. It owns no research capability of its own — it is a conductor, not an instrument. Its deliverable is not text; it is **a correct first move plus a visible trail** the user can descend into.

### What fails if this surface is wrong (/BP second-order)

- **If it generates prose that bypasses citation validation,** it becomes a chatbot and silently destroys the product's one moat (provenance). This is the load-bearing risk; the whole design exists to prevent it.
- **If it hides the steps it took,** the user cannot trust or correct the research, and downstream synthesis inherits unexamined gaps.
- **If it feels like a search box,** users will not discover the 11 specialist surfaces behind it — the Concierge must *teach* the workbench by routing into it, not replace it.

### Boundary rule (non-negotiable)

The Concierge may only call **contracted, grounded endpoints** (`locate`, `autoResearch`, `ask`/grounded chat, `insight`, retrieval). It has **no** free-text generation path that is not either (a) citation-validated against stored passages, or (b) explicitly labeled as an un-grounded plan/among ("here is what I intend to do") that performs no factual assertion.

## GOAT benchmark

| Reference | What we must match | What we must exceed |
|---|---|---|
| **Perplexity / ChatGPT Deep Research** | conversational entry, multi-step search, cited report in minutes | their 37%+ citation-failure rate — ours refuses rather than fabricates; ours persists results into a durable library, they don't |
| **NotebookLM** | source-grounded chat over your material; "answer only from sources" trust | ours spans locate→acquire→graph→learn, not just uploaded docs; ours runs local/offline |
| **Arc Max / Raycast AI "ask anything" bars** | instant, low-friction, keyboard-first invocation from anywhere | ours routes into specialist surfaces instead of dead-ending in a chat bubble |

**Unfair advantages to lean on:** local-first (works with cloud keys absent), a real epistemic graph behind the answer, citation validation as a hard gate, and coverage-honesty reporting no competitor offers.

## Interaction model — the four intent classes

The Concierge classifies each request into one of four intents (deterministic keyword pre-classifier + `CognitionProvider` fallback), each mapping to an existing capability chain:

| Intent | Trigger examples | Orchestration chain | Primary output |
|---|---|---|---|
| **EXPLAIN** ("Tell me about", "What is") | topic phrase, question | grounded `ask` over current project → if thin coverage, offer Auto Research | cited briefing + "researched N sources / M passages" |
| **RESEARCH** ("Research", "Find everything on", "Go deep on") | imperative + topic | `autoResearch` outline → run → report; coverage-honesty footer | outline preview → run progress → report artifact |
| **COMPARE / ANALYZE** ("Compare", "Show me how X vs Y", "What's the argument") | 2+ entities or relational verb | retrieval per entity → `insight` with dialectical/red-team framework | comparison/insight card with grounding score |
| **NAVIGATE / SHOW** ("Show me the graph", "Open my notes on") | surface noun | resolve target + deep-link into specialist surface | direct route (no generation) |

Ambiguous input → the Concierge asks **one** clarifying question with 2–3 concrete options (never a blank re-prompt). Every non-NAVIGATE answer ends with **"Descend into:"** chips that deep-link to Reader / Evidence / Graph / Insights / Auto Research pre-scoped to this query.

## UX spec

### Layout

- **Primary placement:** new first primary-nav surface `concierge` (Sparkles icon), becomes the default landing surface for a project. Order: Concierge · Notebook · Search · Auto Research · Insights, rest under More.
- **Global invocation:** the existing `/` shortcut currently jumps to Search; add `Ctrl/Cmd-K` to open a Concierge command palette overlay from *any* surface (compose box + recent intents), so it's reachable without leaving context. `/` behavior preserved for Search to avoid muscle-memory breakage.
- **Composition:** a calm centered column (max ~760px) — a single large prompt input with a subtle intent hint ("Ask, research, compare, or show…"), below it a **conversation/transcript trail** of turns. Each turn renders as an *evidence card*, not a chat bubble.

### The evidence card (the core component)

Primary → secondary → debug hierarchy:

1. **Answer** (primary): grounded prose with inline `[S#]` citations reusing the existing `CitationMarkdown` component (click → Reader scroll-to-passage — already built).
2. **Trust strip** (primary, always visible): grounding score badge · "N sources · M passages" · provider actually used (e.g. "Gemini" or "local/heuristic") · egress state dot. Reuses `graphVisuals` color semantics (supported/weak/conflicting).
3. **Plan trail** (secondary, collapsible "How I got this"): the ordered steps the Concierge ran (classified as RESEARCH · searched tiers · retrieved · synthesized), each step a chip that opens its own audit. This is the anti-blackbox guarantee.
4. **Coverage honesty footer** (secondary): tiers searched (local / academic / web / OmniDL) with hit counts, what failed, what was not attempted.
5. **Descend-into chips** (primary CTA row): Reader · Evidence · Graph · Insights · Auto Research, each pre-scoped.
6. **Raw / debug** (hidden by default): request id, timing, token/egress cost.

### Key interactions

- Submit (Enter) → optimistic turn appears with a **step-by-step progress rail** (reuse `ResearchProgressRail`) streaming via existing SSE (`auto-research/outline/stream`, `agents/runs/:id/stream`).
- Each completed step is inspectable mid-run; user can **cancel** (bounded — respects existing run cancellation).
- EXPLAIN with thin coverage surfaces an inline **"I only found N sources — run deeper research?"** prompt → one tap escalates to RESEARCH (the honest-degradation moment).
- COMPARE renders a two-column grounded card with a shared-vs-distinct split and a "conflicts" flag when evidence disagrees.
- Keyboard: full journey by keyboard (input focus on load, Tab through chips, Enter to descend, Esc closes palette); no icon-only control without an accessible name.

### States (every one required)

| State | Behavior |
|---|---|
| Empty / first-load | Centered prompt + 3 example intents seeded from the demo project ("Tell me about …", "Compare … and …", "What am I missing on …?") — no cloud key required |
| Loading | Progress rail with live step labels; skeleton evidence card |
| Partial data | Show what resolved; badge unresolved tiers in the coverage footer; never block on one failed provider |
| No evidence | Explicit refusal card: "I couldn't ground an answer. Here's what I searched and what you can do" + Research / broaden / ingest actions — **never** an ungrounded guess |
| Error | Safe message + retry; provider/daemon failures name the actual failure (embedding degraded, OmniDL offline → manual_review) |
| Local-only | Fully functional with heuristic provider; trust strip shows "local" and offers escalation only if egress is enabled |

### Color / semantics

Reuse `graphVisuals` + `styles.css` tokens exclusively: grounding score uses the support palette (supported=green, weak=amber, conflicting=red, unsupported=neutral); egress dot uses existing provider-state colors; no new color language.

## Implementation notes

### Files (new / touched)

- **New** `src/client/surfaces/ConciergeSurface.tsx` — the surface + evidence-card transcript.
- **New** `src/client/components/EvidenceCard.tsx` — reusable turn card (answer + trust strip + plan trail + coverage footer + descend chips).
- **New** `src/client/hooks/useConcierge.ts` — turn state, SSE wiring, intent submit.
- **New** `src/server/hub/concierge.ts` — `orchestrateConcierge(projectId, input)`: intent classify → compose existing hub calls (`locator`, `autoResearch`, `retrieval`/`ask`, `insightEngine`) → assemble a `ConciergeTurn` with plan trail + coverage report. **No new research logic** lives here; it only sequences.
- **New** `src/shared/contracts.ts` additions: `conciergeRequestSchema`, `ConciergeTurn`, `ConciergeStep`, `CoverageReport` types.
- **Touch** `src/client/components/Header.tsx` — add `concierge` surface + Sparkles icon, make it default primary; add Cmd-K palette hook.
- **Touch** `src/server/routes.ts` — `POST /api/projects/:id/concierge` + `GET /api/projects/:id/concierge/stream` (SSE, reuse event-bus pattern).
- **Touch** `src/client/utils/surfaceNav.ts` — register `concierge` route + default.

### APIs (all existing; Concierge composes them)

- Intent → `POST /projects/:id/ask` (grounded chat, citation-validated) for EXPLAIN.
- → `POST /projects/:id/auto-research/outline` + `/runs` (+ SSE) for RESEARCH.
- → `insightEngine` via existing insight run for COMPARE/ANALYZE.
- → surface deep-link (client-only) for NAVIGATE.
- All model calls go through the **A1 `CognitionProvider`** (classification + any summary), so provider is swappable and egress-gated.

### Contracts sketch (illustrative, not final)

```ts
ConciergeStep = { kind: "classify"|"locate"|"retrieve"|"research"|"synthesize";
                  label: string; status: "running"|"ok"|"failed"|"skipped";
                  auditRef?: string }
CoverageReport = { tiers: { name: "local"|"academic"|"web"|"omnidl";
                            searched: boolean; hits: number; note?: string }[];
                   notAttempted: string[] }
ConciergeTurn = { id; intent; answerMarkdown; grounding; provider;
                  steps: ConciergeStep[]; coverage: CoverageReport;
                  descend: { surface: Surface; scope: unknown }[] }
```

### Verification (before "done")

- `tsc --noEmit` + full test suite green (add `concierge.ts` orchestration unit tests: one fixture per intent + no-evidence refusal + provider-degraded path).
- Contract tests: `conciergeRequestSchema` accept/reject.
- Browser E2E: submit EXPLAIN on demo project → cited card renders → click `[S#]` reaches Reader; submit with no coverage → refusal card (not a guess); Cmd-K opens palette from another surface. Run at 1440×900 and Pixel-7 mobile per AGENTS.md.
- Predeploy gate (`build`, `check:bundle`, drills, smoke) unaffected; bundle budget re-checked (new surface is client code — keep under JS 900KB ceiling).

### Guardrails carried from the plan

- Refusal path has **no** ungrounded fallback text generator.
- Coverage report is asserted in a fixture run (coverage-honesty law).
- OmniDL tier only appears once the Acquisition Broker (A3) exists; until then the `omnidl` tier renders as "not attempted — capture broker pending", which is itself honest.

## Decisions (locked 2026-07-28, "Go ahead")

1. **Landing surface:** Concierge sits alongside Notebook as the new default surface; Notebook stays one tap away. Rationale: least disruptive, preserves existing muscle memory, and lets Concierge earn the default slot on merit.
2. **Global palette:** Deferred to Tier B. Ship the surface-only version first; `Cmd-K` invocation layers on once the intent pipeline is proven on one surface.
3. **COMPARE framework:** Dialectical synthesis is the default, with a per-turn override chip in the composer. Rationale: a strong default beats a mandatory choice; the override keeps power users unblocked.

