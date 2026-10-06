# MasterPlan — Scholar Epistemic Object Forward Path

**Author:** The Architect (`/MasterPlan`)  
**Date:** 2026-08-17  
**Scope:** Scholar Track A — from shipped Claim substrate (Tier A/B) through Tier C and the epistemic climate beyond  
**Constraint:** This document lives in `synthesis/epistemic-object-forward/` only. It does not modify runtime Scholar until an explicit merge.

---

## Four Moves (mandatory)

### 1. Design purpose (one sentence)

**Research progress must be measured in the evolution of falsifiable Claims with receipts—not in chat turns, reports, or agent runs that can diverge.**

### 2. The crux

**How do we extend a local-first Claim identity across projects and future surfaces without creating a second, ungrounded knowledge base or violating Track A boundary?**

Every wrong answer either (a) recentralizes on Brain/Postgres, (b) treats federation as sync-everything, or (c) adds UI chrome without canonical identity. The crux is **portable identity with refuse-by-default grounding**.

### 3. Master Concept

### **Claim Constellation**

> A Claim is a star; its MethodRun, pins, timeline, and falsifiers are its spectrum. A **Claim Constellation** is the governed graph of Claims linked across projects by explicit, revocable **epistemic edges**—never by implicit chat memory.

The Constellation is not a new product. It is the **grammar** that makes Tier A/B (single-project Claim) scale to Tier C (cross-project, exportable, WEAVER-ready) without breaking local-first trust.

### 4. Process commitment

This plan walks Phases 1–6 below. Each phase names a concrete output. The Seven Laws filter every decision.

---

## Phase 1 — The Listening

### Stated ask

Proceed after Tier B; use MasterPlan before further implementation; isolate synthesis in a new folder.

### Real problem (behind the symptom)

Tier A/B solved **in-project coherence**: Breakthrough mints a Claim, Lines bind it, Concierge can work on it, timeline/export/ablation exist. The symptom “we need Tier C” is really: **Claims are still trapped in one SQLite project**. Cross-project research, replication handoffs, and future WEAVER reasoning pages cannot treat Claims as first-class citizens that travel with provenance.

### Unstated constraints (heard)

| Constraint | Implication |
|------------|-------------|
| Track A boundary | No mandatory Brain, Postgres KG, or MemoryLog runtime |
| Existing substrate | Research Lines, MethodRun, agent tools, bundle v1 are load-bearing |
| Trust kernel | Refuse ungrounded novelty; method provenance is law |
| User directive | Plans and synthesis live outside `src/` until merge authorized |
| Verification culture | No false completion; lint/tests gate any merge |

### Underlying human need

The researcher needs to **trust that an insight they formed Tuesday is the same object they refine Friday**, share with an agent, export to a collaborator, and later **challenge** without the system silently forking into competing truths.

### Output — Singular purpose

**Give every serious research insight one portable identity that survives projection across lines, projects, and tools—while remaining falsifiable and locally sovereign.**

---

## Phase 2 — The Excavation

### Problem space map

```
                    ┌─────────────────────────────────────┐
                    │         Claim (Epistemic Object)     │
                    │  thesis · rung · falsifiers · status │
                    └──────────────┬──────────────────────┘
           provenance            │              projections
    ┌──────────────┐    ┌────────┴────────┐    ┌──────────────┐
    │  MethodRun   │    │ Research Line   │    │ Concierge    │
    │  envelope    │    │ pins · log      │    │ turns        │
    └──────────────┘    └─────────────────┘    └──────────────┘
           │                      │                      │
           └──────────────────────┼──────────────────────┘
                                  │
                    ┌─────────────▼─────────────┐
                    │   Tier C gap (today)      │
                    │ cross-project edges       │
                    │ federation contracts      │
                    │ WEAVER parity (read model)│
                    └───────────────────────────┘
```

### Requirements (conceptual)

| ID | Requirement | Tier |
|----|-------------|------|
| R1 | Claim identity stable across export/import | B ✓ |
| R2 | Timeline with diffs, including unbound Claims | B ✓ |
| R3 | Cross-project **reference** without merge-by-default | C |
| R4 | Explicit epistemic edge types (supports, contradicts, replicates, derives) | C |
| R5 | Federation = contract hooks, not central DB | C |
| R6 | WEAVER = same MethodRun/Claim API as reasoning page substrate | C |
| R7 | Ablation evolves from heuristic → replay-backed where possible | C+ |
| R8 | Optional Brain/MemoryLog **mirror**, never source of truth | Climate |

### Analogues (cross-domain)

| Domain | Pattern | Borrow |
|--------|---------|--------|
| Git | object + ref + merge refusal | Claim + edge + verify-draft |
| CRDT | identity + causal history | timeline events |
| Clinical trials | protocol + primary endpoint + pre-registration | MethodRun + thesis + falsifiers |
| DOI/citation graph | directed edges, no content merge | epistemic edges |
| Christopher Alexander | pattern + context | Claim Constellation grammar |

### Key tensions

1. **Portability vs. grounding** — exported Claims must not become authoritative without local re-grounding.
2. **Cross-project link vs. central graph** — edges are pointers + metadata, not silent ingestion of foreign passages.
3. **WEAVER parity vs. Track A scope** — parity means **API/read-model contract**, not porting a second OS.
4. **Federation vs. simplicity** — hooks must work with zero remote peers (degraded honest state).

### Crux (restated)

The design must answer: *What is the minimal edge type system that makes a Claim Constellation trustworthy without a central brain?*

**Answer direction:** Typed **Epistemic Edges** between Claim IDs (local or foreign URI), plus **Import as Fork** (never silent overwrite), plus **Grounding Gate** on any cross-project pin.

### Output — Excavation complete

Problem space mapped; crux = portable identity with refuse-by-default grounding; tensions named for Phase 3 resolution.

---

## Phase 3 — The Vision

### Master Concept (expanded)

**Claim Constellation** — Claims are nodes. Edges are explicit, typed, and auditable. A project owns its Claims; it may **reference** foreign Claims via stable URIs (`scholar://project/{id}/eo/{id}` or bundle hash). Breakthrough Mode **mints**; export **forks**; federation **points**; WEAVER **renders** the same ledger.

### Concept tests (Seven Laws)

| Law | Pass? | Note |
|-----|-------|------|
| I Unity | ✓ | One Claim identity; edges are relations, not copies |
| II Purpose | ✓ | Serves falsifiable research progress |
| III Hierarchy | ✓ | Claim > Line projection > chat |
| IV Integrity | ✓ | Import=fork; no fake authority |
| V Longevity | ✓ | URIs + bundle contract versioning |
| VI Living Structure | ✓ | Edges addable/revocable; rung evolves |
| VII Revelation | ✓ | Surfaces *structure of disagreement* across projects |

### Falsifiable hypotheses (for later EVAL)

- **H1:** Cross-project edges increase verify-draft acceptance rate vs. raw cross-project search.
- **H2:** Import-as-fork reduces duplicate Claim count vs. silent import.
- **H3:** WEAVER read-model parity cuts duplicate MethodRun catalog work by ≥50% when WEAVER ships.

### Output — Master Concept locked

**Claim Constellation** governs all Tier C decisions.

---

## Phase 4 — Conceptual Architecture

### Major domains

| Domain | Responsibility | Serves |
|--------|----------------|--------|
| **Claim Core** | Identity, rung, status, thesis, falsifiers | Everything |
| **Provenance Spine** | MethodRun, envelope, breakthrough upsert | Minting trust |
| **Projection Layer** | Research Line, Concierge, Insight report | Human/agent UX |
| **Timeline Ledger** | Events, diffs, concierge_turn | Auditability |
| **Edge Fabric** *(Tier C)* | Typed links between Claims | Constellation |
| **Federation Gateway** *(Tier C)* | Resolve foreign URIs, fetch bundle, refuse on miss | Cross-project |
| **WEAVER Projection** *(Tier C)* | Read-only reasoning page over same descriptors | Future surface |
| **Grounding Gate** | verify-draft, pin-health, transition refuse | Trust kernel |

### Hierarchy (what serves what)

```
Grounding Gate
    └── Claim Core
            ├── Provenance Spine (MethodRun)
            ├── Timeline Ledger
            ├── Edge Fabric
            └── Projection Layer (Line, Concierge, UI)
                    └── Federation Gateway (optional peer)
                            └── WEAVER Projection (optional renderer)
```

### Epistemic edge types (minimal set)

| Edge | Meaning | Grounding rule |
|------|---------|----------------|
| `supports` | Local thesis strengthened by foreign Claim | Pin or cite foreign bundle digest |
| `contradicts` | Explicit tension | Both Claims must expose falsifiers |
| `replicates` | Attempt to reproduce | New MethodRun required locally |
| `derives` | Fork lineage | Import-as-fork event on timeline |
| `related` | Weak association | No evidentiary weight |

Edges are **metadata + optional pin**, never automatic passage merge.

### Federation model (contract-first)

**Not:** sync all SQLite DBs to Brain.  
**Is:** optional `POST /federation/resolve` accepting a Claim URI or bundle digest; returns **read-only snapshot**; local Claim chooses to create edge or import fork.

Degraded states (must be visible):

- `peer_unreachable` — edge pending, no snapshot
- `digest_mismatch` — foreign Claim changed; re-resolve required
- `grounding_refused` — local pin rejected

### WEAVER parity (intent)

WEAVER does not duplicate thinking methods. It **consumes**:

- MethodDescriptor catalog shape
- MethodRun ledger rows
- Claim + timeline + ablation views

Parity = **same JSON contracts** Scholar already exposes via agent OpenAPI + bundle v1, plus a **`weaver.page.v1` read model** that maps Claim Constellation to a reasoning layout (topology panel, adversarial panel, Claim header).

### Critical user journeys (Tier C)

1. **Cross-link:** Researcher links Project B’s exported Claim into Project A as `supports` edge; pins local passages; verify-draft passes.
2. **Replicate:** Researcher imports fork, runs Breakthrough on local library, compares rungs on timeline.
3. **Disagree:** Researcher adds `contradicts` edge; Concierge works on Claim with both falsifier sets visible.
4. **Handoff:** Researcher exports bundle; collaborator imports fork; URIs stable in bundle metadata.
5. **WEAVER read:** External page renders Claim + MethodRun without write path (write returns through Scholar API).

### System grammar (pattern rules)

1. **One canonical Claim per thesis identity per project** (upsert rules from Breakthrough).
2. **All mutations are transitions** — no silent row overwrites without timeline diff.
3. **Foreign = URI + digest** — never implicit equality.
4. **Import = fork** — new Claim id; `derives` edge to source URI.
5. **Promotion to testable** requires methodRunId + falsifier (existing law).
6. **Edges never elevate rung** — only MethodRun + transitions do.

### Output — Conceptual architecture

Domains, hierarchy, edge types, federation gateway, WEAVER projection, journeys, and grammar defined. Ready for refinement.

---

## Phase 5 — The Refinement

### Law-by-law challenge

| Element | Challenge | Resolution |
|---------|-----------|------------|
| Edge Fabric | Could become second KG | Edges attach only to Claim IDs; no free-floating nodes |
| Federation | Could bypass OmniDL/grounding | Gateway returns snapshots; pins still local passages |
| WEAVER parity | Scope creep | Read-model only in Tier C; write path stays Scholar |
| Cross-project | Could merge libraries | **Never** auto-ingest foreign passages |
| Bundle v1 | Missing URI/digest | Extend to v2 in synthesis folder first |
| Ablation | Heuristic only | Tier C keeps heuristic; Tier C+ adds replay flag |

### Edge cases

- **Circular derives:** allowed but displayed; no automatic rung inheritance.
- **Deleted foreign Claim:** edge → `peer_missing`; local Claim unaffected.
- **Same bundle imported twice:** second import blocked or forced new fork with new id (user choice in flexible zone).
- **Unbound Claim + cross-project edge:** allowed; timeline still works (Tier B guarantee).

### Minimum Tier C slice (conceptual MVP)

Must ship together as one coherent Constellation MVP:

1. Epistemic edge CRUD (local project scope)
2. Claim URI + digest in bundle v2
3. Import-as-fork with `derives` timeline event
4. Cross-project **reference resolve** (local file or peer URL hook — contract only)
5. Agents UI: Constellation panel (edges list + degraded states)
6. WEAVER `weaver.page.v1` JSON schema (read model, no UI in WEAVER yet)

### Deferred (honest)

- Live peer sync / Brain MemoryLog mirror
- Full replay ablation (MethodRun re-exec)
- Marketplace / public Claim sharing
- CECA / subscription cockpit adapters

### Output — Refined specification

Tier C MVP bounded; laws satisfied; no orphan features.

---

## Phase 6 — Design Completion

### Tier roadmap (conceptual releases)

| Release | Name | Intent | Success signal |
|---------|------|--------|----------------|
| **C0** | Constellation MVP | Edges + URI bundle + import fork | User links two projects’ Claims with visible edge |
| **C1** | Federation hook | Resolve foreign URI (file/HTTP contract) | Pending/degraded states honest |
| **C2** | WEAVER read contract | `weaver.page.v1` schema + sample renderer stub in synthesis | Same Claim renders from export JSON |
| **C3** | Replay ablation | Optional MethodRun replay flag | Ablation matches replay outcome ≥80% on fixtures |
| **Climate** | Brain mirror (optional) | MemoryLog INSIGHT rows reference Claim URI | Track B optional; Track A still standalone |

### Non-functional requirements

- Local-first: all Tier C features work offline with file-based bundle resolve.
- Idempotent: edge create + import fork respect `clientOpId`.
- Glass-box: every edge mutation → timeline event.
- Agent-discoverable: new tools in capabilities catalog when merged.
- Versioned contracts: `epistemic_object.bundle.v2`, `weaver.page.v1`.

### Decision records (ADR-style)

**ADR-1: Import is always fork.**  
*Context:* Silent merge creates authority confusion.  
*Decision:* Import creates new Claim + `derives` edge.  
*Consequence:* More rows; perfect auditability.

**ADR-2: Federation is snapshot, not sync.**  
*Context:* Track A forbids central DB dependency.  
*Decision:* Gateway fetches read-only snapshot; local grounding required for pins.  
*Consequence:* Stale digests possible; UI must show `digest_mismatch`.

**ADR-3: WEAVER parity = contract, not codebase fork.**  
*Context:* thinking/ substrate already destined for WEAVER.  
*Decision:* Publish read schema; Scholar remains write authority.  
*Consequence:* WEAVER team unblocked without Scholar scope explosion.

**ADR-4: Synthesis folder gate.**  
*Context:* User requires isolation before merge.  
*Decision:* All Tier C specs + prototype code live under `synthesis/epistemic-object-forward/` until explicit merge PR.  
*Consequence:* Slight duplication until integration; zero accidental production drift.

### Risks

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Edge UI feels like “another graph” | Medium | High | Always anchor UI on Claim chip; edges secondary |
| Bundle v2 drift from v1 | Low | Medium | v1 import path preserved; v2 optional fields |
| Federation scope creep | High | Critical | C1 = contract + file resolve only |
| WEAVER waits on Scholar | Medium | Medium | Ship read schema in synthesis first |

### Open questions (for Builder / user)

1. Preferred URI scheme: `scholar://` vs `ais://claim/`?
2. Is file-based peer resolve (shared folder) enough for C1, or HTTP required?
3. Should `contradicts` auto-create a paired todo on Research Line?
4. Climate Brain mirror: opt-in export only, or never in Scholar?

---

## Design Standards checklist

| Dimension | Met? |
|-----------|------|
| Completeness | ✓ Tiers C0–C3 + climate defined |
| Coherence | ✓ All serves Claim Constellation |
| Clarity | ✓ Domains, edges, journeys explicit |
| Elegance | ✓ Minimal edge set; import=fork |
| Robustness | ✓ Degraded federation states |
| Beauty | ✓ Constellation metaphor structural |
| Longevity | ✓ URI + versioned bundles |
| Integrity | ✓ No silent merge |
| Professionalism | ✓ ADRs, risks, open questions |

---

## Builder Handoff Brief

*(Full detail also in [BUILDER_HANDOFF.md](./BUILDER_HANDOFF.md))*

### Core intent

Scholar becomes the **local sovereign mint** for Claims and the **constellation hub** for how Claims relate across projects—without becoming a central brain or a chat app.

### Non-negotiables

1. Claim remains canonical identity (not Line, not MethodRun row alone).
2. Import-as-fork with timeline `derives` event.
3. Cross-project edges typed; no auto passage merge.
4. Grounding gate on promotion and thesis change (existing refuse semantics).
5. Track A standalone; federation hooks optional and degradable.
6. All implementation starts in `synthesis/epistemic-object-forward/` until merge authorized.

### Flexible zones

- Exact URI string format
- HTTP vs file federation transport in C1
- Constellation UI layout (list vs mini-graph)
- Bundle v2 optional fields ordering
- Whether `related` edge is in C0 or C1

### Known tensions

- Portability vs grounding → resolved by fork + local pins
- WEAVER vs Track A → resolved by read contract only
- Feature richness vs boundary → federation contract-first

### Critical user journeys

Cross-link, replicate, disagree, handoff, WEAVER read (see Phase 4).

### Failure sensitivities

- Silent import (fatal to trust)
- Edge without digest (staleness invisible)
- Bypassing verify-draft on foreign thesis text

### Recommended Builder sequence (conceptual only)

1. Draft contracts in synthesis (`bundle.v2`, `edge` types, `weaver.page.v1`)
2. Prototype edge + fork logic in synthesis with tests against fixture DB
3. EVAL Tier C MVP against Ideal Model Card from APEX-EVAL brief
4. Single merge PR to `src/` with migration + routes + UI
5. `/MasterBuild` execution plan per merge PR

---

*End MasterPlan — Scholar Epistemic Object Forward Path*  
*Next action: review this plan; authorize C0 synthesis in `synthesis/epistemic-object-forward/contracts/` and prototype modules.*
