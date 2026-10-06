# APEX-EVAL Breakthrough Brief — The Epistemic Object

**Depth mode:** Full APEX-EVAL  
**Anchor:** Scholar Track A (`L:\AIS\schmoco-research-engine\v2`)  
**Date:** 2026-08-13  
**EVAL recommendation:** SHIP (after Tier A contract below)  
**Implementation status (2026-08-13):** Tier A **shipped**. Tier B **shipped** (timeline/diff, export bundle, Concierge Claim, ablation).

---

## Real problem & leverage (BP)

**Altitude:** 50k — What is the unit of AI-assisted research?

Scholar today has excellent *parts*: Research Lines (coherence), Thinking Methods / Breakthrough Mode (invention with provenance), agent substrate (tools + verify-draft), graph, Concierge. The **real problem** is not missing features — it is that these parts do not share a single **epistemic identity**. A MethodRun can diverge from a Research Line; a “breakthrough” can exist as a report without being a first-class, bindable, falsifiable object that agents and humans co-own.

Industry weather: better chat, better RAG, multi-agent theater.  
Climate: whoever defines the **unit of co-investigation** — something that is simultaneously claim, evidence web, method provenance, and working set — owns the next decade of research AI.

**Leverage (Meadows):** Paradigm — *research progress = chat turns* → *research progress = evolution of Epistemic Objects with receipts*. Structure second: one canonical object with projections (line views, breakthrough report, graph materialization). Parameters (UI polish) are low leverage.

---

## Primary breakthrough thesis

### **The Epistemic Object (EO)**

> Scholar’s revolutionary unit is not a chat message, document, or agent run — it is an **Epistemic Object**: a durable, project-scoped record that binds *hypothesis ↔ evidence pins ↔ method provenance ↔ verification rung ↔ falsifiers ↔ Research Line projection* into one canonical identity that humans and agents can only mutate through provenance-preserving operations.

**Why this is not a feature list:** It changes what Scholar *is*. Chat becomes a verb on EOs. Breakthrough Mode becomes an EO factory. Research Lines become the live projection of EO state. Agents stop “saying things” and start **proposing EO transitions** that `verify-draft` / MethodRun / pin-health can accept or refuse.

**Inevitable in hindsight:** Science already works this way (claim + methods + evidence + replication conditions). Scholar accidentally reinvented the pieces; EO is the reunification.

---

## Method provenance + falsifiers

| Pathway | Role |
|---------|------|
| BP | Named unit-of-work as paradigm leverage |
| Isomorphism | Laboratory notebook + versioned scientific claim + git commit object |
| Existing substrate | Research Lines + MethodRun + BreakthroughEpistemicEnvelope |
| Adversarial | “Is EO just a fancy InsightReport?” — No: InsightReport is an artifact; EO is the mutable epistemic identity those artifacts attach to |

**Falsifiers (thesis dies if):**
1. Users cannot tell an EO apart from “another note type” in ≤30s of use.
2. Ablation: removing EO identity (keeping Lines + Breakthrough Mode separate) yields identical research outcomes and trust.
3. Tier A cannot ship without Track B Brain/Postgres.
4. Agents can still persist ungrounded claims beside EOs (second knowledge base).

---

## APEX artifacts

### Essence
Make *constituted, falsifiable knowledge moves* the product — not conversation.

### Strengtheners
1. Unify MethodRun + Research Line + Breakthrough envelope under one `epistemic_object` id.
2. All agent writes = proposed EO transitions (accept/refuse with glass-box log).
3. Verification rung (V0–V4) lives on the EO, not only on report JSON.
4. Pins are EO evidence edges; missing anchors degrade the EO visibly.
5. Breakthrough Mode’s output *is* an EO (or EO revision), not a orphan report.

### Future Vault

| Idea | Value | Why not now |
|------|-------|-------------|
| Cross-project EO federation | Climate AIS | Needs Track B contracts |
| EO market / shared replication | Network effects | Premature without local trust UX |
| Automatic ablation harness UI | Science-grade | Tier B after identity ships |

### Isomorphisms
1. **Git commit** — content-addressed change with parent, message, tree; EO transition ≈ commit of epistemic state.
2. **FDA/clinical case report form** — structured claim with required fields (methods, evidence, contraindications); incomplete forms cannot “ship.”
3. **CRDT collaborative document** — one identity, many projections; conflict rules explicit.

**Where analogies break:** Git is silent on truth; EO must encode *epistemic* status (rung, falsifiers), not only history. Clinical forms assume institutional authority; Scholar must remain personal/local-first.

### Reframes
1. Stop building “Insight Lab features”; start minting Epistemic Objects.
2. Research Line is a *view*, not the source of truth — EO is.
3. “Breakthrough” is an EO that survived adversarial pack at ≥V1 with falsifiers present.

### Falsifiable hypotheses
- **H1:** Binding MethodRun + Line under EO reduces contradictory agent claims (measurable: verify-draft refusals for off-EO writes).
- **H2:** Users export/share EOs more than raw chat transcripts when both exist.

### GOAT bar
Best-in-class research AI does not answer questions — it **maintains a living, receipts-backed claim graph** that refuses to forget how it knew.

### Non-negotiables
- Track A only for Tier A
- No second ungrounded store
- Method provenance + falsifier fields required on EO create from Breakthrough Mode
- Refuse novelty without Evidence pins or explicit `speculative` rung

### Tiers
| Tier | Scope | Quality gate |
|------|--------|--------------|
| **A** | `epistemic_objects` table + API; Breakthrough Mode creates/updates EO; Research Line binds `epistemicObjectId`; agent propose-transition tool; UI: EO identity chip on Line + Breakthrough report | lint/tests green; EO create requires methodRunId OR explicit speculative; verify-draft can target EO |
| **B** | EO timeline/diff; ablation “remove method” view; Concierge “work on EO”; export EO bundle | User can see rung evolve; export round-trips |
| **C** | Federation hooks; WEAVER page parity; cross-project EO links as first-class | Track B optional |

---

## EVAL artifacts

### Ideal Model Card
- **Purpose:** A Scholar breakthrough must redefine the unit of research work in a way that is local-first, receipts-backed, and implementable on existing substrate.
- **Success criteria:**
  1. Names one concept (not a backlog)
  2. Changes paradigm/structure leverage, not only UX
  3. Builds on Research Lines + MethodRun + agent substrate
  4. Track A shippable without Brain
  5. Includes falsifiers
  6. Tier A executable without further invention
  7. Survives “is this just another note?” adversarial test
  8. Aligns with existing breakthrough laws (provenance, anti-ungrounded novelty)
- **Assumptions:** Contestable — “EO” naming may evolve; identity must not.
- **Rubric:** 5 = inevitable reunification of shipped parts; 3 = strong feature; 1 = chat redesign

### Evidence Ledger

| ID | Kind | Locator | Note |
|----|------|---------|------|
| E1 | doc | `docs/TRACK_A_BOUNDARY.md` | Track A local-first; Track B out |
| E2 | doc | `docs/superpowers/specs/2026-08-01-agent-substrate-research-lines-design.md` | Research Line = working set; agents claim only what Scholar grounds |
| E3 | doc | `docs/superpowers/specs/2026-08-08-thinking-methods-substrate-design.md` | MethodRun; topology+adversarial; refuse ungrounded breakthroughs |
| E4 | code | `src/server/hub/thinking/breakthroughComposer.ts` | Epistemic envelope V0–V4, MethodRun, graph materialization |
| E5 | code | `src/server/hub/thinking/methodRegistry.ts` | breakthrough_mode protocol composition |
| E6 | doc | `HANDOFF.md` 2026-08-01/02 | Substrate shipped; Lines + thinking parallel |
| E7 | gap | Design cross-read | Method runs / lines / claims can diverge — no single identity |

### Scoring table

| Dimension | Score | Evidence | Bias note |
|-----------|-------|----------|-----------|
| Correctness (fits repo) | 5 | E2–E5, E7 | — |
| Completeness (thesis+tiers) | 4 | Tier A contract | Tier B/C sketched only |
| Clarity | 5 | Named EO + falsifiers | — |
| Efficiency (leverage) | 5 | E7 reunification vs new product | — |
| Robustness (Track A) | 5 | E1 | — |
| Adaptability | 4 | Projections allow UI evolution | Name may churn |
| Alignment (laws) | 5 | E3 | — |

### Findings
- **Major:** Naming risk — “Epistemic Object” is abstract; Tier A UI must ship a plain label (e.g. **Claim Object** / **Research Atom**) beside formal name. *Remediation:* replace bare EO chrome with dual label: user-facing “Claim” + internal `epistemic_object`.
- **Minor:** Envelope already partially exists on BreakthroughReport — avoid duplicate JSON. *Remediation:* replace nested-only envelope with EO row + report FK.

### Strengths
Reuses shipped substrate (E2–E5); paradigm-level; falsifiable; Track A clean.

---

## Tier A execution contract

Executable next cut (no further strategy required):

1. **Schema:** `epistemic_objects` — `id`, `project_id`, `research_line_id?`, `title`, `thesis_text`, `rung`, `status` (`speculative|testable|surviving|refuted`), `falsifiers_json`, `method_run_id?`, `insight_report_id?`, `created_at`, `updated_at`.
2. **API:** CRUD + `POST .../transitions` (propose thesis/rung/pin/falsifier changes) with `clientOpId`; glass-box events on bound Research Line.
3. **Breakthrough Mode:** on success, upsert EO from envelope; set `method_run_id`; require falsifiers or mark `speculative`.
4. **Research Lines:** optional `epistemicObjectId`; pin/gap views prefer EO-linked pins.
5. **Agent tool:** `epistemic_object_propose` in capabilities catalog; reject writes that bypass EO when line is EO-bound.
6. **UI:** Claim chip on Agents → Research Lines + Breakthrough report header linking to EO.
7. **Tests:** create-from-breakthrough; refuse ungrounded transition; line bind round-trip.

**Out of Tier A:** federation, WEAVER, Cockpit WS, Track B.

---

## Handoff

- **Next:** `/MasterBuild` or implement Tier A against this spec  
- **UI elevation:** `/DOMINATE-RESEARCH-UI` for Claim/EO surfaces  
- **Skills shipped this session:** `/EVAL` v4 (activation rewrite), `/APEX-EVAL` composite  

---

## Meta (protocol receipts)

- APEX Genius insight that changed Tier A: **EO as canonical identity** (Lines become projection; Breakthrough becomes factory) — without this, Tier A would have been “polish Breakthrough UI.”
- EVAL: Ideal Model frozen before scoring; recommendation **SHIP** with Major naming remediation folded into Tier A dual-label.
