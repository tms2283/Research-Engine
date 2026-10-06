# Scholar × PARADIGM — Epistemic Workbench Strategy

**Date:** 2026-08-13
**Depth:** Full APEX → Brainstorm → DOMINATE-RESEARCH-UI → MasterBuild
**Execution boundary:** Scholar Track A remains a standalone, local-first research workbench. PARADIGM, CECA, OWM, Herma, and WEAVER are research programs or future providers—not runtime dependencies.

## APEX summary

**Stated ask:** Analyze Scholar thoroughly and improve it in light of current PARADIGM work.
**Real problem:** Scholar already has an unusually broad research loop, but its strongest differentiator—epistemic governance—is less visible than its feature count. In Breakthrough Mode, method provenance exists in the backend, yet the interface can still make a generated synthesis feel more settled than it is. The product must make the status of knowledge as legible as the knowledge itself.

**North-star outcome:** Scholar becomes the empirical workbench around PARADIGM: the place where research candidates are sourced, decomposed, stress-tested, falsified, independently checked, preserved, and migrated down a verification ladder. It does not become the PARADIGM runtime.

## Panorama

### Actors and incentives

- **Owner/researcher:** wants non-obvious progress without self-deception.
- **Scholar:** owns sources, passages, claims, synthesis, graph, evidence, artifacts, and local audit history.
- **Cognition provider:** proposes interpretations; it must remain replaceable and may not grade its own output as truth.
- **PARADIGM programs:** supply hypotheses, experiments, and future callable mechanisms behind stable seams.
- **Independent verifier:** reruns falsifiers or reconciles claims outside the generating MethodRun.

### Epistemic flow

`source → passage → structural target → hypothesis → falsifier → adversarial stress test → independent verification → artifact/graph → future reuse`

The existing application already owns almost every object in this flow. The leverage point is not a new surface; it is an explicit epistemic envelope that travels with outputs.

### Current strengths

- Local-first SQLite workbench with visible egress controls.
- Citation grounding and refusal paths.
- Search, reader, evidence, graph, artifact, and learning loops are already connected.
- Thinking Methods Substrate records deterministic topology, creative and adversarial passes, and a durable MethodRun.
- Breakthrough reports already carry falsification tests, structural targets, and method provenance.
- Track A boundaries prevent speculative architecture work from destabilizing the shipped tool.

### Load-bearing gaps found

1. **Combined-report citation collision:** creative and adversarial passes each start citations at `[S1]`; merging their evidence without remapping can point a valid citation at the wrong displayed passage.
2. **Adversarial ≠ independent:** the UI did not state strongly enough that red-team and steel-man passes belong to the same generating protocol.
3. **Grounding ≠ truth:** a grounding percentage can be mistaken for a truth probability or replication score.
4. **Artifact lineage break:** Breakthrough export used the creative-pass insight ID, so the saved artifact omitted the combined protocol result and verification context.
5. **MethodRun invisibility:** durable receipts existed but were not discoverable as a first-class UI object.
6. **Epistemic debt was latent:** missing evidence references, missing falsifiers, and absent independent review were inferable but not presented as a queue.
7. **Mobile failure:** Insight Lab retained its desktop two-column layout below 920 px and stretched a dead row before results.
8. **Control/theme defect:** global form styling inflated radio controls, and `--accent` was referenced without being defined.

### Leverage hypothesis

Make epistemic status a deterministic, inspectable product object. This raises trust across synthesis, export, graph materialization, and future PARADIGM experiments without coupling Scholar to experimental runtimes.

## Brainstorm

### Seed distilled

- **Seed:** Scholar as a breakthrough-oriented research workbench.
- **Non-negotiable essence:** provenance, local custody, inspectable reasoning, and no deceptive confidence.
- **Real job:** help the owner discover ideas worth testing while continuously distinguishing what ran, what is grounded, what is testable, and what is actually verified.
- **Boundary:** never turn speculative system architecture into a product claim or hard runtime dependency.

### Challenge framings

- How might every synthesis answer “what would falsify this?” before it asks for trust?
- How might Scholar make independent verification the natural next step, not an afterthought?
- How might PARADIGM’s verification ladder become useful without laundering judgments into false precision?
- How might a MethodRun behave like a CI build receipt for research?
- How might nulls, contradictions, and failed graph materialization remain first-class outcomes?
- How might experimental engines plug in later without changing Scholar’s epistemic contract?

### Divergent paths

| Path | Value | Risk | Placement |
|---|---|---|---|
| Verification envelope on synthesis | Immediate trust and decision clarity | Could become decorative if model-generated | **Now—derive deterministically** |
| MethodRun receipt explorer | Reproducibility and auditability | History without replay can feel passive | **Now—surface receipts** |
| Correct combined dossier export | Preserves full lineage | Duplicate/large content | **Now—store compact run summary, load pass evidence** |
| Claim lifecycle ledger | Active/superseded/refuted states | Cross-surface schema work | Next sprint |
| Experiment preregistration | PARADIGM-native research workflow | Can become a generic project manager | Next sprint, bounded to claims/falsifiers/arms/gates |
| Verification coverage dashboard | Shows V0–V4 distribution and migration | Meaningless before enough episodes | Later, after persisted claim rungs |
| Replay/ablation controls | Directly supports causal credit | Requires stable executor/provider contracts | Later, behind agent tools |
| Direct CECA/OWM/Herma integration | Unique experimental capability | Premature coupling and false status | Future Vault—only after stable HTTP/tool contracts |
| Automatic import of `X:\Paradigm` | Fast corpus setup | Filesystem coupling, secrets, provenance ambiguity | Separate opt-in import design |

### Convergence

**Strengthens now:** citation remapping, deterministic verification envelope, correct dossier export, visible MethodRun receipts, falsification queue, honest copy, mobile/a11y/theme repair.
**Save for later:** claim lifecycle, preregistration, coverage migration, replay/ablation.
**Separate project:** PARADIGM runtime orchestration and cross-repo execution.

## Illumination

### Isomorphisms

1. **Research as continuous integration.** A MethodRun is a build; sources are dependencies; deterministic checks are tests; hypotheses are release candidates; independent replication is deployment approval. The product should show a research “build receipt,” not only prose.
2. **Verification debt as technical debt.** Missing falsifiers and unresolved claims are not footnotes; they are named liabilities that accumulate interest when reused downstream.
3. **Citation namespace as a linker problem.** Each internal pass owns a local `[S#]` namespace. A combined report must relocate those references exactly as a linker relocates symbols, or provenance silently corrupts.

### Reframe that changes Tier A

The Insight Lab’s output is not “a breakthrough report.” It is a **candidate plus a verification plan and execution receipt**. “Breakthrough” names the search protocol, not the epistemic status of the result.

### Falsifiable hypotheses

- **H1:** Making independent-review status and verification debt visible reduces the rate at which users export V4 synthesis as if it were verified. Falsified if export behavior and later corrections do not change in a user harness.
- **H2:** A combined dossier with remapped citations yields zero citation-to-passage mismatches across creative/adversarial pass permutations. Falsified by any deterministic fixture that resolves a displayed citation to the wrong passage.
- **H3:** Proof receipts improve rerun/review completion without materially slowing the first synthesis flow. Falsified if task completion time rises substantially with no increase in verification actions.

### Where the analogies break

- Research truth is not binary like a build; many claims remain V2–V4.
- A passing falsifier suite does not prove novelty or universal truth.
- The owner’s judgment cannot be reduced to machine checks without destroying the ladder’s honesty.

## GOAT standard

### Benchmarks

- **Zotero:** match durable source identity and citation-oriented export.
- **Elicit:** match structured evidence comparison and explicit evidence gaps.
- **NotebookLM:** match corpus-grounded interaction, exceed it with inspectable method and verification status.
- **Obsidian:** match durable artifacts and graph reuse, exceed it with evidence-bearing edges and MethodRun lineage.

### Non-negotiables

- A generated “breakthrough” is never labeled as a verified discovery.
- Grounding is described as citation alignment, never truth probability.
- Internal adversarial passes never count as independent verification.
- Every combined citation resolves against the displayed global evidence index.
- Export preserves the complete protocol result and MethodRun ID.
- Graph materialization failure is recorded, not silently implied as success.
- Missing evidence and falsification tests become visible verification debt.
- Mobile never hides provenance to save space.
- Experimental engines enter through stable provider/tool interfaces only.

## MasterBuild handoff

**Build purpose:** Make Scholar’s Breakthrough Mode a proof-carrying, exportable research instrument that remains trustworthy under provider churn and PARADIGM evolution.
**Build crux:** Epistemic status must be derived from observable report structure and run receipts, never asserted by the generating model.
**Build concept:** A deterministic epistemic envelope around an existing multi-pass modular monolith.

### ADR-001 — Preserve Track A and integrate through seams

**Decision:** Do not import PARADIGM, CECA, OWM, Herma, or WEAVER as runtime dependencies. Reuse `CognitionProvider`, agent tools, OpenAPI, and MethodRun contracts when a stable callable endpoint exists.
**Why:** This preserves constructability, local operation, test isolation, and honest status boundaries.

### ADR-002 — Deterministic verification envelope

**Decision:** Compute rung, coverage, debt, egress, graph status, and independent-review status from persisted run/report data. Do not ask an LLM to self-label verification.
**Trade-off:** The first version is intentionally conservative: evidence-linked + falsifiable hypotheses are V1, while interpretation without that gate is V4. V2/V3 require future persisted outcomes.

### ADR-003 — Relocate citations before composition

**Decision:** Remap each internal pass’s local citation namespace to the combined passage index before rendering or export.
**Why:** A minimum grounding score cannot detect a presentation-layer reference collision after individually valid passes are merged.

### ADR-004 — Export the MethodRun, not the first pass

**Decision:** Add a MethodRun dossier export that loads the stored creative/adversarial reports, uses the combined markdown, preserves source coverage, and records independent verification as false.
**Why:** Output lineage must represent what the user saw.

## Delivered Tier A slice

- Deterministic `BreakthroughEpistemicEnvelope` with V0–V4 rollup, evidence/falsifier coverage, verification debt, egress, graph state, and confidence semantics.
- Citation remapping for adversarial markdown and tension references into the global combined evidence corpus.
- Combined Breakthrough verification dossier export from the MethodRun.
- Persisted combined markdown and envelope in MethodRun outputs.
- Verification Envelope component, hypothesis rung/status badges, falsification queue, and proof-receipt history.
- Explicit “red-team is not replication” and “grounding is not truth probability” language.
- Keyboard path (`Ctrl/⌘ + Enter`) for the proof-carrying protocol.
- Mobile single-column layout, no stretched dead row, correct radio/checkbox sizing, and theme token repair.
- Desktop and Pixel 7 visual QA paths, including optional populated-result capture.

## Tier B — next sprint

The companion [Epistemic Object brief](./2026-08-13-epistemic-object-breakthrough-design.md) sharpens this tier into one canonical claim identity spanning MethodRun, Research Line, evidence pins, rung, and falsifiers. The envelope delivered here is the conservative first projection of that object, not a competing knowledge store.

1. Persist claim-level lifecycle: `candidate → testing → supported|contradicted|inconclusive → superseded|retired`.
2. Add preregistration cards: hypothesis, arms, metric, gate, falsifiers, exclusions, and data hash.
3. Support independent verification runs linked to (but separate from) the generating MethodRun.
4. Record V2 forecast shadows and resolution dates; do not auto-create them from vague prose.
5. Add excluded-question ledger and public/private strata for evaluation projects.
6. Add a claim-centered Evidence view showing rung migration and negative results.

**Tier B gates:** schema migrations reversible; independent verifier identity explicit; no pooled calibration across rungs; null/failed/inconclusive equally renderable; source and MethodRun links survive export/import.

## Tier C — Future Vault

- Replay-ablation UI and causal credit visualization.
- Weekly verification coverage/migration dashboard after sufficient episodes exist.
- PARADIGM experiment pack templates for D1–D6 and the First-Domain Proof.
- Stable CECA/OWM/Herma adapters once they expose versioned HTTP/MCP/tool contracts.
- Optional, consented local-corpus intake for PARADIGM with secret screening and provenance manifests.

## Acceptance gates

- `tsc --noEmit` passes.
- Thinking Methods tests include citation relocation and rung semantics.
- Full Vitest suite passes.
- Production build and bundle budget pass.
- 1440×900 and Pixel 7 captures pass for empty and populated Insight states.
- Happy path shows evidence, MethodRun, rung, debt, and independent-review status.
- Low-grounding/error path remains visible and never upgrades epistemic status.
- Combined export contains the verification handoff and marks independent verification false.

## Assumption audit

- **Load-bearing:** citation references remain recognizable as `[S#]`; if providers emit other handles, the remapper needs a versioned citation parser.
- **Load-bearing:** a falsification test extracted as prose is only a V1 plan, not V0 evidence.
- **Risk:** users may read “V1” as a score. Mitigation: every rung always ships with a plain-language label and rationale.
- **Risk:** MethodRun outputs grow. Mitigation: persist combined markdown and compact envelope, not duplicate passage bodies.
- **Risk:** full claim-ladder work becomes decorative. Mitigation: Tier B must add state transitions and independent runs before dashboards.

The governing product law is now explicit: **Scholar may help generate bold ideas, but it earns trust by making the path from candidate to verified result inspectable, conservative, and difficult to fake.**
