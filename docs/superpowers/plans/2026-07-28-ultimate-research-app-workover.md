# APEX Workover — The Ultimate AI Research App

**Date:** 2026-07-28
**Protocol:** Full APEX (/BP → /Brainstorm → /Genius → /GOAT), with /researcher grounding, /synthesis (InfraNodus) input, /synapse amplification, /dominate-research-ui surface bars.
**Stated ask:** Make Scholar "THE Ultimate AI Research app" — better than every elite research/notebook/learning tool, JARVIS-like assistant, total-internet acquisition via OmniDL, powered eventually by experimental local AI (CECA/OWM/Hybrid).
**Real problem:** Scholar is a *workbench* (excellent, shipped, trustworthy) but the vision is a *research intelligence*. The gap is not more features — it is three missing planes: an orchestration plane (conversational intent → multi-step research), an acquisition plane contract (OmniDL as the hands, formalized), and a personal cognition plane (knowing the user: what they know, how they learn, what to pre-fetch). Everything else is deepening, not widening.

## 1. Panorama (/BP)

### Three-plane system map

```
INTERACTION PLANE   "Tell me about X" — Concierge/JARVIS, briefings, pedagogy, voice (later)
        │            intent → orchestrated calls to existing Zod-contracted APIs
COGNITION PLANE     Scholar hub (SHIPPED, 248/248): locate → ingest → retrieve → ground →
        │            synthesize → evidence → graph → learn → export
ACQUISITION PLANE   OmniDL daemon (:7777): hard-target capture, anti-bot, vault
                     Scholar NEVER bypasses; handoff via locator handler taxonomy
```

### Leverage points (ranked)

1. **Paradigm — provenance as product.** Every 2026 competitor (Perplexity, ChatGPT Deep Research, NotebookLM) still fabricates citations (Columbia Tow Center audit: 37% citation-failure rate is the *best in class*). Scholar mechanically validates citations and refuses ungrounded answers. That is the moat; every new plane must inherit it.
2. **Goals — orchestration over accretion.** The highest-leverage build is a thin Concierge that composes the ~80 capabilities that already exist, not an 81st capability.
3. **Structure — the contracts are the tool schemas.** Scholar's Zod contracts (`src/shared/contracts.ts`) convert mechanically to LLM function-calling schemas. The JARVIS layer is mostly plumbing, not research.
4. **Structure — formalize the OmniDL seam.** One versioned Acquisition Broker contract ends the "two apps, unclear integration" confusion permanently.
5. **Parameters — analytics depth** (InfraNodus slice, pedagogy ladder, extraction tables): valuable, but after the above.

### Trajectory (weather vs climate)

- *Weather:* feature envy of Perplexity/NotebookLM release cycles.
- *Climate:* assistants are converging on "deep research agents"; their unsolved problems are trust (citations), persistence (no durable knowledge base), and privacy (cloud-only). Scholar already owns all three answers locally. Winning trajectory: become the **trustworthy, persistent, private deep-research agent** — do not chase breadth.

### OmniDL integration — the decision

**Scholar = library + brain. OmniDL = field agent.** Separate processes, one seam:

- Locator already emits `recommendedHandler: omni_dl | local_ingest | manual_review`; `hub/omnidlHandoff.ts` exists. Formalize into an **Acquisition Broker**: Scholar POSTs a capture job to OmniDL (`:7777`), polls/streams status via the existing jobs pattern, ingests the returned artifact with full provenance (`captured_via: omni_dl`, capture method recorded).
- Versioned contract (`AcquisitionRequest v1` / `AcquisitionResult v1`) + health probe + graceful degradation to `manual_review` when the daemon is offline. OmniDL can keep evolving freely behind the contract — this is the answer to "OmniDL has changed from just that function": Scholar depends on the contract, never on OmniDL's internals.
- Anti-bot/bypass stays **exclusively** in OmniDL (Track A boundary, legal/ethical isolation, and it keeps Scholar's Trust Kernel clean). The user experiences ONE app because the broker makes handoffs invisible: Search → result marked "heavy/protected" → "Capture via OmniDL" → source appears in library when done.
- Honesty requirement: "find everything on the Internet" is not a truthful claim for any system; the GOAT version is **coverage honesty** — every research run reports which tiers were searched (mainstream / academic / obscure / OmniDL-captured), what failed, and what was not attempted. No competitor dares show this.

## 2. Refined Concept (/Brainstorm + /researcher)

**Essence (non-negotiable):** a private research intelligence that can be *trusted* — every claim traceable, every gap admitted, every provider action visible. "The Workbench may be uncertain… it may never be deceptively confident" already is the essence; the workover extends it from workbench to assistant.

**Real job-to-be-done:** "Give me genuine understanding of any topic — faster, deeper, and more honestly than I could build it myself — and make it stay with me" (learning, not just answers).

### Elite-feature pool (converged; source-grounded 2026 landscape)

| Steal/match from | Capability | Scholar status |
|---|---|---|
| Perplexity / ChatGPT Deep Research | multi-step cited research reports, 2–4 min | Auto Research exists; needs report depth + Concierge trigger |
| NotebookLM | source-grounded chat, audio overviews, personas | grounded chat + audio scripts exist; personas → pedagogy ladder |
| Elicit | extraction tables across papers (sample size, methods, effects) | **missing** — Tier B |
| Consensus / scite | supporting vs contrasting citation contexts | epistemic edges exist; citation-context import **missing** — Tier B |
| Connected Papers / ResearchRabbit | citation-graph exploration, recommendations | graph exists; academic citation edges partial |
| InfraNodus | co-occurrence networks, Louvain communities, betweenness, structural gaps, diversity score | **specced 2026-07-28** (synthesis session) — Tier A |
| Readwise | spaced resurfacing of highlights | FSRS exists; resurfacing digests **missing** — Tier B |
| Obsidian / Tana | linking, canvas, structured tags | graph/canvas exist |

### Inventions nobody has (ours)

1. **Gap-driven autonomous research loop** — detect structural gap (deterministic, InfraNodus-style) → launch Auto Research run → ingest cited evidence → re-measure the gap. Detection→acquisition→verification, closed. No product on the market closes this loop.
2. **Knowledge Delta briefings** — graph time-travel productized: "what changed in my understanding this week," with epistemic diffs (new claims, resolved contradictions, closed gaps).
3. **Understanding Meter** — FSRS review history + retrieval coverage = a per-topic map of what *you* actually know vs what your library knows vs what exists (locator). Drives what to study and what to research next. This is the personalization seed CECA envisions, built from data Scholar already collects.
4. **Coverage honesty reports** — see Panorama; provenance for the *search process itself*.
5. **Adversarial co-pilot** — red-team/falsification frameworks (exist) turned into a standing mode: every major synthesis auto-generates its strongest counter-argument from evidence.

### Future Vault (valuable, not now)

| Idea | Why not now |
|---|---|
| Ambient behavior monitoring / proactive pre-research (CECA vision) | privacy design + jobs infra first; start with explicit watchlists → morning briefs |
| Voice I/O JARVIS | after Concierge text loop proves itself |
| Multi-user / collaboration | out of Track A scope |
| Plugin marketplace | after plugin surface stabilizes |
| Graph → art/music (InfraNodus toy) | off-mission |

## 3. Illumination (/Genius)

### Isomorphisms

1. **Device drivers (OS design).** OmniDL : Scholar :: driver : kernel. The kernel never touches hardware directly; it calls a stable driver ABI. Encode the Acquisition Broker as that ABI and the coupling question dissolves.
2. **Public-health surveillance.** The strongest systems report coverage and confidence, not just counts ("tested N, positivity P, blind spots B"). Import directly as the coverage-honesty report — the thing that makes total-corpus claims defensible instead of marketing.
3. **A good tutor (pedagogy).** A tutor models the student, not just the subject: assesses prior knowledge, adapts explanation depth, spaces review. This is the Understanding Meter + pedagogy ladder — and it is exactly the CECA "know how the user learns" vision reduced to something buildable from FSRS + retrieval data Scholar already has.

### Bisociative collision

**Retrieval-Augmented Generation × spaced-repetition memory.** RAG grounds the *machine*; FSRS grounds the *human*. Fuse them: the same passage embeddings that answer a question also schedule what the user should review, and review performance re-weights what retrieval surfaces next. The library learns the user while the user learns the library — a mutual homeostasis loop no current tool runs.

### Reframes that change the roadmap

1. **From "answer engine" to "understanding engine."** The deliverable is not a report; it is a measurable change in what the user knows. This makes the Understanding Meter core, not garnish, and differentiates from every answer-first competitor.
2. **From "AI at the core" to "orchestration at the core, AI as swappable provider."** Do NOT couple to Gemini or to any single model — not even the experimental local ones. Put every model call behind the provider interface that already exists (`embeddingRegistry` pattern). Then Gemini today, CECA/OWM/Hybrid tomorrow, is a config change, not a rewrite. (See §4 architecture note.)
3. **From "find everything" to "prove what was searched."** Coverage honesty is more valuable and more honest than an impossible completeness claim.

### Falsifiable hypotheses

- *H1:* If the Concierge composes existing contracted APIs, a "Tell me about X" flow ships in Tier A without new research capabilities. **Falsified if** intent→tool mapping requires new hub logic beyond schema exposure.
- *H2:* Deterministic structural-gap detection produces research questions users rate as good as or better than LLM-only questions. **Falsified if** gap questions test worse on a fixture topic set.

### Local-AI architecture note (CECA / OWM / Hybrid)

Found on `X:\`: `CECA` (causal-scale research kernel, Python/uv), `OWM` (stability/emergence program), `Experiments\Hybrid Model` (SNCA experiments), plus Paradigm research (hyperdimensional computing, neuromorphic). These are **research-stage kernels**, not drop-in LLM servers. Recommendation: do **not** wait on them and do **not** couple to them. Define a `CognitionProvider` interface (chat/complete, embed, rank) with an OpenAI-compatible local adapter. Gemini is the current provider; when any X: architecture exposes an HTTP endpoint, write one adapter. This keeps the "brand new AI architecture" dream alive as an additive step and protects the shipped app from experimental churn.

## 4. GOAT Standard & Roadmap

**GOAT bar:** a private research intelligence where you state a topic in natural language; it plans and runs a multi-tier search (local + academic + web + OmniDL capture), ingests with full provenance, produces a cited synthesis that refuses to fabricate, teaches it to you at your level, tracks what you now know, and tells you honestly what it could not find — all offline-capable, all model-agnostic.

**Non-negotiables (inherited + new):**
- Citations resolve or the answer refuses. (existing law — never weaken)
- Local-only default; every egress visible and gated. (existing law)
- Coverage honesty on every research run. (new law)
- Every model call behind `CognitionProvider`; no hard Gemini coupling. (new law)
- OmniDL only via versioned Acquisition Broker; capture provenance recorded. (new law)
- No feature ships without empty/loading/error/local-only states + `tsc --noEmit` + tests green. (existing discipline)

### Tier A — ship next (compose what exists; highest leverage)

| # | Deliverable | Anchor | Gate |
|---|---|---|---|
| A1 | `CognitionProvider` interface + Gemini adapter + local OpenAI-compatible adapter; route insight/agents through it | mirror `embeddingRegistry.ts` | provider swap by config; local_only uses local/heuristic; tests |
| A2 | **Concierge** surface: "Tell me about / Show me X" → intent classify → orchestrate existing `locate`/`autoResearch`/`insight`/`grounded chat` APIs → cited briefing | contracts → tool schemas | one flow end-to-end, citations validated, keyboard + mobile |
| A3 | **Acquisition Broker v1**: `AcquisitionRequest`/`Result` contracts, OmniDL health probe, job POST+poll, degrade to `manual_review` | extend `omnidlHandoff.ts` + jobs | daemon-up capture path + daemon-down graceful test |
| A4 | **Coverage honesty report** on Auto Research + Concierge runs (tiers searched / failed / skipped) | `autoResearchReport.ts` | report asserts tier set in a fixture run |

### Tier B — next sprint (deepen analysis & memory)

| # | Deliverable | Anchor |
|---|---|---|
| B1 | Discourse Analytics slice: co-occurrence network + Louvain + betweenness + structural gaps + diversity score; "Discourse" graph view + Analytics card | 2026-07-28 synthesis spec; `graphology` deps |
| B2 | Gap → question → Auto Research closed loop (the invention) | B1 + `autoResearch.ts` |
| B3 | Extraction tables (Elicit-style) across sources: user-defined columns, populated from passages with citations | `retrieval.ts` + `artifacts` |
| B4 | Understanding Meter + spaced-resurfacing digests (RAG×FSRS loop) | `learningReview.ts` + retrieval |
| B5 | Pedagogy ladder (ELI5 → expert personas) on Concierge/insight output | `synthesisFrameworks.ts` |

### Tier C — vault / horizon

Knowledge Delta weekly briefings (graph time-travel productized); adversarial standing co-pilot; citation-context (support/contrast) import; voice I/O; ambient proactive pre-research with an explicit privacy contract; local-architecture adapters for CECA/OWM/Hybrid once any exposes an endpoint.

### Quality gates per tier

- **A:** full predeploy gate (`lint`, `test`, `build`, `build:server`, `check:bundle`, drills, smoke) + browser E2E of the new Concierge flow at 1440 and mobile + Acquisition Broker daemon-up/daemon-down tests.
- **B:** deterministic fixtures for metrics/gaps (seeded, stable), extraction-table golden test, Understanding-Meter unit tests; bundle budget re-checked (graphology server-side to avoid client growth).
- **C:** per-item Definition of Ready before scheduling.

### Assumption audit (what must hold)

- **Load-bearing:** Scholar's contracts are complete enough to orchestrate without new hub logic (H1). If false, A2 grows into hub work — re-scope before building.
- **Risk:** Concierge could become a thin wrapper that *feels* like a chatbot and tempts ungrounded output. Containment: Concierge has no text-generation path that bypasses citation validation; it can only call contracted, grounded endpoints.
- **Risk:** experimental local models tempt premature coupling. Containment: the `CognitionProvider` boundary is mandatory in A1 *before* any assistant work.

### Handoff

- Implement Tier A with minimal diffs; pair with verification-before-completion.
- Surfaces (Concierge, Discourse view) → run through `/dominate-research-ui` bars before building UI.
- Update `MASTER_PLAN.md` Completion Dashboard + `HANDOFF.md` with evidence as each item lands.

