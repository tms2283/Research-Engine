# Builder Handoff Brief — Claim Constellation (Tier C)

**Source:** [MASTERPLAN.md](./MASTERPLAN.md)  
**Date:** 2026-08-17  
**Boundary:** Implementation prototypes live in `synthesis/epistemic-object-forward/` until merge PR approved.

---

## Core intent

Give every serious research insight **one portable Claim identity** that can link across projects via explicit epistemic edges—while remaining local-first, falsifiable, and refuse-by-default on grounding.

The user should feel: *"My breakthrough is an object I can evolve, export, link, and challenge—not a chat I have to re-find."*

---

## Non-negotiables

1. **Claim Core is canonical** — Research Line, MethodRun, Insight report are projections; never competing stores.
2. **Import-as-fork** — No silent merge of foreign Claims; always new local id + `derives` timeline event.
3. **Typed epistemic edges only** — `supports`, `contradicts`, `replicates`, `derives`, `related`; no generic "link".
4. **Grounding gate preserved** — Cross-project content enters only via pins of **local** passages or verified draft; foreign thesis text is reference, not authority.
5. **Track A standalone** — Federation is optional contract hooks; degraded states must be visible (`peer_unreachable`, `digest_mismatch`).
6. **Synthesis gate** — No edits to `src/` until this brief is accepted and merge explicitly requested.
7. **Verification** — lint + tests green on any merge; no false completion.

---

## Flexible zones

| Area | Builder latitude |
|------|------------------|
| URI scheme | `scholar://project/.../eo/...` vs hash-first |
| C1 transport | Shared-folder file resolve vs localhost HTTP |
| Constellation UI | List-first vs compact graph |
| Bundle v2 fields | Ordering, optional metadata |
| `related` edge | C0 or defer to C1 |
| Auto-todo on `contradicts` | Product choice |

---

## Known tensions (resolved or open)

| Tension | Resolution |
|---------|------------|
| Portability vs grounding | Import=fork; pins local only |
| Federation vs central Brain | Snapshot resolve, not sync |
| WEAVER vs Scholar scope | Read contract `weaver.page.v1`; Scholar owns writes |
| Ablation heuristic vs replay | Heuristic in C0; replay flag in C3 |

**Open:** Brain MemoryLog mirror (climate) — opt-in only vs never.

---

## Critical user journeys

1. **Cross-link** — Link exported Claim from Project B into Project A with `supports` edge + local pins.
2. **Replicate** — Import fork, run Breakthrough locally, compare rungs on timeline.
3. **Disagree** — Add `contradicts` edge; both falsifier sets visible during Concierge work-on-Claim.
4. **Handoff** — Export bundle v2 with URI + digest; collaborator imports fork.
5. **WEAVER read** — External page renders Claim + MethodRun from JSON; mutations route to Scholar API.

---

## Failure sensitivities

| Failure | Effect |
|---------|--------|
| Silent import merge | Destroys trust kernel — **reject** |
| Edge without digest | Stale foreign Claims invisible |
| Auto-ingest foreign passages | Second ungrounded KB |
| Skipping timeline on edge CRUD | Breaks glass-box contract |
| Tier C requiring Postgres | Violates Track A |

---

## Open questions (defer to user / Builder)

1. URI authority: project id only, or content-hash primary?
2. C1 peer resolve: file-only acceptable for first merge?
3. Should agents refuse cross-project thesis paste without `epistemicObjectId` target?
4. Climate: export Claim URIs to MemoryLog — in scope or parked?

---

## Conceptual release slices (for MasterBuild)

### C0 — Constellation MVP
- Edge types + CRUD (local)
- Bundle v2 (URI, digest, sourceClaimUri)
- Import-as-fork + `derives` event
- UI: Constellation panel on Claim chip

### C1 — Federation hook
- Resolve URI → snapshot (file contract minimum)
- Degraded state enums in API + UI

### C2 — WEAVER read contract
- `weaver.page.v1` schema in synthesis
- Sample static renderer consuming export JSON

### C3 — Replay ablation
- Optional MethodRun replay for ablation compare

---

## Acceptance tests (conceptual)

- Fork import creates new id; original URI preserved on edge.
- Cross-link does not increase local passage count unless user pins.
- verify-draft refuses pasted foreign thesis without local citations.
- Export v2 → import → timeline shows `derives`.
- Federation unreachable → edge status `peer_unreachable`, no crash.
- WEAVER sample renders Tier B bundle without Scholar server running.

---

## Handoff to `/MasterBuild`

When user authorizes implementation:

1. Read shipped Tier A/B behavior in app (do not duplicate thesis work).
2. Implement contracts + prototype under `synthesis/epistemic-object-forward/`.
3. Run `/APEX-EVAL` or `/EVAL` on C0 before merge.
4. Single integration PR touching `src/` with migration, hub, routes, UI, tests.
5. Update HANDOFF only in merge PR, not in synthesis drafts.

---

*Builder Handoff Brief v1.0 — Claim Constellation Tier C*
