# GOAT — Scholar, the research instrument

**Subject:** The operating system for Scholar (Research Workbench v2, Track A) and for the person who uses it.
**Stake:** A claim someone will act on. A fluent sentence that outruns its sources is a loss.
**Audience:** The researcher, the builder, and any agent that changes this tree.
**Anchor:** No single living product is the GOAT. The composite is the evidence-synthesis tradition (inspectable grounds, graded confidence, organized skepticism) installed in a local library the researcher still owns. NotebookLM showed source-locked conversation. Zotero showed custody. Elicit showed structured extraction. Obsidian showed a local graph a person can live in. Scholar's own contract, in `MASTER_PLAN.md` and the August 2026 epistemic specs, is stricter than any of those on one point: epistemic status travels with the output and cannot be cosmetically upgraded.

This document is an instruction set. It is not a feature list and it is not permission to add surface area.

---

## 1. Overview and why it matters

Scholar exists so one person can turn scattered sources into inspectable knowledge without giving up custody of the sources, the reasoning, or the private text.

The loop is the product:

```text
Locate → Acquire with consent → Extract → Index → Retrieve → Reason → Verify → Export
   ↑                                                                       ↓
   └──────── provenance, policy, observable state, and audit ─────────────┘
```

A feature that does not strengthen a stage of that loop, or the honesty of the handoff between stages, is a distraction. The workbench may be uncertain, incomplete, offline, or degraded. It may not be deceptively confident.

The highest-stake use is not "a nice chat with my PDFs." It is a decision, a paper, or a line of argument where the reader must be able to answer, in one gesture: where did this come from, what would break it, and what was not looked at.

## 2. The GOAT standard and ideal portrait

### The standard

A GOAT research instrument does four things in the same moment:

1. It answers from the library the person actually has.
2. It shows the passage, not a vibe.
3. It says when the library cannot support the sentence.
4. It keeps the status of that sentence stable when the sentence is copied, graphed, or exported.

Pretty good software summarizes. GOAT software makes ignorance legible.

### Portrait — the researcher

The person who gets the value out of this instrument:

- Starts from a question that could be wrong, and writes the falsifier before collecting fans of the idea.
- Reads the method and the limit before trusting the abstract.
- Keeps a library they can open offline, with titles, dates, and passage pins, not a pile of chat transcripts.
- Treats a model as a fast reader with no memory of the world beyond the pins it was given.
- Stops when the coverage is too thin, and records the stop as part of the result.
- Comes back tomorrow and finds the same project, the same claim, and the same open question.

### Portrait — the instrument

Scholar at the standard:

- Opens on the next honest action. With sources, that is a question. Without sources, that is add a file or a link, with web search still off.
- Concierge classifies intent (explain, research, compare, navigate) and either cites, descends into the right surface, or refuses.
- Notebook asks across selected sources and can show why this answer: query, reason, provider requested, provider used, egress blocked.
- Search does not offer a query that cannot leave an empty local library.
- Reader turns a selection into a note or a highlight that still points at the passage.
- Graph edges are either evidence-backed or explicitly a person's assertion. Decorative edges are a defect.
- Insights are candidates with a grounding signal and a verification path. "Breakthrough" names a search protocol, not a finding.
- Evidence holds the claim–passage relationship, including conflict.
- Outputs keep lineage. An export that strips status is a corrupted export.
- Agents and Auto Research spend budget in the open, outline first, and may not egress under `local_only`.
- Settings is where egress, providers, and citations are changed on purpose. The default project mode is `local_only`. Source text leaves the machine only in `allow_configured_providers`, and only for an approved call.

### Hypothetical ceiling

Laws that stay: a model does not become a witness; a passage that was never ingested cannot be cited; consent still gates the network.

What a post-GOAT instrument would add, and what Scholar's own specs already name without having fully surfaced:

- A living disagreement map: supporting passage, contradicting passage, and silence, on one claim.
- A knowledge delta: what changed in the library and in the claim's rung since last week, at passage level.
- Coverage as a first-class object: the sources that were in scope, the sources that were skipped, and why the search is still not complete. The Instrument already treats search as never complete. The ceiling is showing that fact beside every answer, not only inside a debug row.

That ceiling is a direction. It is not a claim that the current build already does it.

## 3. How mastery in this domain actually developed

The lineage that matters:

- Bush's Memex (1945) named the private, linked research library. The link was the insight.
- Luhmann's slip box made the note the unit, and forced every note to say what it connects to. A note that connects to nothing dies.
- Organized skepticism, as Merton described the scientific ethos, is a social norm: claims stay open to attack by people who did not author them. A personal workbench has to install that norm inside one skull.
- Reference managers (Zotero and its peers) won custody and citation mechanics. They did not win synthesis.
- Local-graph tools (Obsidian and its peers) won daily thinking and portability. They did not win "this sentence is supported by that passage, and that one fights it."
- Source-grounded chat (NotebookLM and its peers) won the feeling of talking to a binder. The failure mode is a smooth answer whose pin is decorative, or a pin the person never opens.
- Evidence-synthesis methods (structured extraction, graded certainty, pre-registered questions) won honesty at the cost of speed. They are the part most AI research tools quietly drop.

Scholar's bet is to keep the speed of a grounded conversation and the refusal rules of a synthesis, on a disk the person controls.

## 4. Foundations

These are not optional sophistication. Below them the product is a chatbot with files.

| Foundation | Why it is load-bearing |
|---|---|
| The passage is the atom | A claim that cannot point at a passage is a draft. |
| The project is the memory | Chat history is not the library. The library survives a new conversation. |
| Egress is a policy, not a mood | `local_only` means source text stays. Changing that is a deliberate act in Settings, with a record. |
| Status is data | Grounded, partial, refused, and candidate are different objects. Prose must not promote one into another. |
| Refusal is a successful result | "Not in these sources" is an answer. Filling the gap with world knowledge is a breach. |
| Consent precedes acquisition | A URL, a provider, or a web search runs only when the action is allowed. |
| The falsifier is part of the claim | A claim with no way to be wrong is a slogan. Claim week exists to mint only what a method run and a pin can support. |
| Export preserves the chain | A packet, a vault, or a bundle that drops citations or status has failed even if the file opens. |

Minimum discipline for the person: one project, sources actually ingested, one question, one look at the pin, one note of what the pin does not say.

Minimum discipline for the builder: no new surface until the loop stage it serves is named, and no success toast for work the system did not do.

## 5. Core mechanisms

**Ingest.** A file or an approved link becomes a source, a document, and passages. If parsing degrades, the degradation is visible. A source marked ready that has no passages is a lie.

**Retrieve.** The question hits the project's index. Scope is either the sources the person selected or the whole project, and the screen says which. Retrieval audits exist so "why this answer" can name the query, the reason, and whether egress was blocked.

**Reason.** Concierge picks an intent. Explain stays on the pins. Compare uses an explicit framework (dialectical by default, or red team, steel man, first principles) and still owes pins. Research proposes a plan and a descent into Search, Auto Research, or Insights. Navigate moves the person to the surface. None of these may invent a citation.

**Verify.** Grounding score, citation count, warnings, and the audit row are the public status. Evidence and the epistemic object (rung, falsifier, method run, research line) are the durable status. An Insight report is an artifact. The epistemic object is the identity those artifacts attach to. Mixing them up makes a report feel settled when it is only a candidate.

**Export.** The packet is the question, the answer, the audit, and the passage ids. Outputs are the home of that packet.

**Policy.** Provider calls are a separate stage from reasoning. Under `local_only` the instrument answers with local or heuristic means, or it refuses. It does not quietly call out.

## 6. Methods and workflows

### The person's default day

1. Open the project that already holds the work. Continue means the same project, not a new empty one.
2. If the library is empty, add a file or a link. Do not search an empty local library.
3. Ask one question in Concierge or Notebook. Read the answer only as far as the first pin, then open the pin.
4. Write down the sentence the pin actually supports, and the sentence it does not.
5. If the question needs more sources, go to Search on purpose. Watch the egress state before anything leaves.
6. When a claim is ready to keep, mint it with a falsifier and a method run. If mint refuses, the refusal is the result.
7. Export a packet when the answer is good enough to leave the screen. If it is not good enough to export, it is not good enough to believe.

### The builder's default loop

Plan against the loop stage. Change the smallest surface that fixes the stage. Build `dist/web` because the live app on port 8787 serves that build. Verify in the browser at 1280×800 and at phone width: the action, the empty state, the refusal, and the thing that must stay visible (provenance, Settings, the project menu). Run the typecheck. Do not declare success from a screenshot of the happy path alone.

### The agent's default loop

Goal lock on the research question or the approved product change.

```text
Plan → Execute → Observe the pins or the test output → Update → Repeat
```

Escalate only for a hard block: missing permission, a destructive act the person did not ask for, or an ethics line (silent egress, fabricated citations, deleting their projects). "The UI could be nicer" is not a block. "I have not looked at the passage" is a block.

## 7. Mastery decomposition

### 7a. Anatomy of the best

- Questions are narrower than the person's curiosity. "What do these two sources say about X, and where do they clash?" beats "tell me everything."
- Every kept sentence has a pin or an explicit label that it is the person's own assertion.
- Conflicts are collected, not averaged away.
- The workbench is quiet until the person asks, then dense exactly where the evidence is.
- The next action is obvious. Advanced machinery (research line, claim, depth, framework, claim week) is one disclosure away, not a wall in front of the question.

### 7b. Talent profile

Useful, not required: comfort with incomplete answers, a bias toward primary sources, and the patience to open the pin. None of these excuse a sloppy library. The instrument is supposed to make the pin easier to open than the prose is to trust.

### 7c. Psychological makeup

Love the craft: the person would read the source with no model in the room.
Hate the loss: a smooth unsupported paragraph is treated as a defect in the instrument or in the session, then fixed.
Ego leaves at the pin. If the passage does not say it, the sentence changes. Anger at a refusal is a signal to add a source or narrow the question, not to jailbreak the refusal.

### 7d. Knowledge architecture

The person needs a working grip on: passage versus source versus note versus claim versus artifact; egress modes; what a citation audit is; what a falsifier is. They do not need the schema.

The builder needs the contracts in `src/shared`, the hub functions that already implement the loop, and the rule that Track A does not grow a second knowledge store.

The agent needs the same nouns, plus the success metric for the task in front of it. An agent that "improves the app" without naming the loop stage will add controls.

### 7e. Cognitive patterns

- **Status first.** Before reading the answer, read whether it is grounded, partial, or a refusal.
- **Disconfirm on purpose.** Ask for the passage that fights the claim before asking for another that agrees.
- **Coverage check.** "What did we not read?" is part of done.
- **One identity per claim.** Reports, graph nodes, and chat turns attach to the epistemic object. They do not each invent their own truth.
- **Degrade in public.** Heuristic embeddings, local fallback, and blocked egress are labels, not embarrassments to hide.

### 7f. Daily practice

For the person, most days: one source in, one question, one pin opened, one sentence corrected or one gap written down. A day with ten chats and zero pins is a failed practice, even if it felt productive.

For the builder: one loop-stage fix, verified in the running app, with egress still `local_only` unless the task was the egress control itself.

For the agent: after each change, look at the screen a person sees. A test that never opens the workbench cannot see a clipped control, a dead search, or a status that got promoted.

### 7g. The dark arts

These are legitimate. They are also how careful people outwork careless ones.

- Read limitations, methods, and funding before the author's conclusion.
- Chain citations backward (who they rely on) and forward (who disagreed).
- Write the falsifier in the claim title's shadow before minting. A mint that refuses an unpinned thesis is the system working.
- Use red team and steel man as frameworks on the same pins. If the conclusion survives only one framework, say so.
- Keep web search off until the local library has been asked. Outside text is a different evidence class (`web_secondary` is not `primary_source`).
- Export the packet at the moment of belief. Future-you will not remember which chat turn you trusted.
- When the model is fluent and the grounding warning is on, believe the warning.

### 7h. Failure protocol

| Failure | Response |
|---|---|
| Answer with no pins | Do not keep the sentence. Ask again scoped to one source, or add the source. |
| Mint refused | Record the refusal. Add the pin or the falsifier. Do not rephrase until it sneaks through. |
| Empty library | Add a file or a link. Do not pretend search can help yet. |
| Provider or network error | Show the degrade. Retry the same action. Do not swap in an unapproved provider. |
| "I already know this" | Check the pin anyway. Familiarity is not a citation. |
| Builder cannot verify | Say what was not verified. Do not mark the work done. |
| Agent is unsure whether an action destroys data | Stop. Deleting projects, flipping egress, and sending source text are hard stops without an explicit ask. |

### 7i. The commandments

1. The passage outranks the prose.
2. Refusal is success when the sources do not support the claim.
3. Egress changes only by an intentional act, and the act is visible.
4. Status never upgrades because the writing got better.
5. The person's library is not feedstock. It stays on their machine unless they allow a specific call.
6. A graph edge says what kind of edge it is.
7. The next session must be able to continue from the project, the claim, and the handoff without a oral retelling.
8. Ship the loop. Do not ship a new room that the loop does not enter.

### 7j. The defining edge

Other tools let a person talk to documents. The edge is that Scholar binds the talk to an epistemic identity: rung, pins, falsifier, method run, retrieval audit, and an egress decision. A competitor can copy the chat box in a week. They cannot copy the rule that the box is forbidden to sound more certain than the pins, unless they build the same chain and refuse to break it under pressure to look smart.

The current product's known gap, stated in its own August 2026 spec, is that this edge is still easier to miss than the feature count. Making status as visible as the sentence is the work. Adding another surface is not.

## 8. Absolute must-not-evers

- Silent egress of source text.
- A citation the retrieval step did not return.
- A graph that looks meaningful and inspects as decoration.
- An empty-library search that cannot succeed.
- Hiding "not in these sources" behind a hedged paragraph that sounds like an answer.
- Promoting an Insight candidate to a settled finding inside the UI copy.
- Deleting or rewriting the person's projects, including the sample notes they kept, as a side effect of a task.
- Declaring a UI change done without exercising the action in the browser.
- A new dependency, a packaged desktop rebuild, or a 24/7 agent daemon slipped in because the architecture felt incomplete.
- Teaching the model to ignore the refusal by prompting harder.

## 9. Metrics and diagnostics

A session is winning when a person can demonstrate all of these on the live app without coaching:

| Check | Pass looks like |
|---|---|
| Custody | Project egress is `local_only` unless they changed it, and they can see that in Settings. |
| Empty start | No sources: the screen offers a file or a link, and does not offer a doomed search. |
| Question | One control is obviously the question. Suggestions ask. Tuning is available and not in the way. |
| Grounding | The answer shows pins or a refusal. Why-this-answer opens the audit. |
| Continuity | Refresh keeps the project. An unsent question can survive. A sent answer can be exported. |
| Claim | An unpinned thesis does not mint. A pinned one can, and the refusal or the rung is visible. |
| Graph | An edge can be opened and named as evidence or as assertion. |
| Phone | The question, the ask action, and the project name are on screen without sideways scrolling. |
| Honesty under failure | Pull the network or the provider and the UI says what degraded. |

Builder diagnostics: `tsc --noEmit`, the relevant tests, `vite build` so port 8787 serves the same UI the person opens, then a browser pass of the changed path and one adjacent path.

Agent diagnostics: if the success metric is not checkable from the screen or the test output, the task is not specified yet. Write the metric, then work.

## 10. Tools and references

Inside this tree, read these before inventing a parallel concept:

- `MASTER_PLAN.md` — the loop and the definition of done.
- `docs/TRACK_A_BOUNDARY.md` — what this product is not.
- `docs/PRIVACY_EGRESS_AND_SECURITY_MODEL.md` — `local_only` and the provider gate.
- `docs/superpowers/specs/2026-08-13-scholar-paradigm-epistemic-workbench.md` — status travels with the output.
- `docs/superpowers/specs/2026-08-13-epistemic-object-breakthrough-design.md` — one claim identity.
- `docs/superpowers/specs/2026-07-28-concierge-surface-design.md` — intent, descent, coverage honesty.
- `HANDOFF.md` — what the last session actually left running.

Outside, for craft rather than for cloning: Bush, "As We May Think" (1945); the slip-box practice; a modern evidence-synthesis handbook (Cochrane-style grading of certainty); the docs of whatever source-grounded notebook the person already respects, used as a bar for pin-opening speed, not as a spec to copy.

## 11. Notes for a future skill

If this blueprint is later turned into a skill for agents that build or operate Scholar, the skill must hard-code:

- Identity: research-instrument keeper. Bias toward inspectable truth, not toward more UI.
- Loop: name the stage before editing.
- Laws: section 7i and section 8, as refusal rules, not as style tips.
- Done: section 9, with browser evidence for UI.
- Escalate only on hard stops in section 7h.

A skill that repeats the feature inventory and omits the refusal rules is a tourist skill. Discard it.

## 12. Wanna go deeper

Worth real study, not slogans:

- How graded certainty (high, moderate, low, very low) should look on a single answer without becoming a dashboard.
- How a contradiction is stored so both passages stay addressable after the prose is rewritten.
- How knowledge-delta briefings diff rungs and pins across a week.
- How far local and heuristic answering can go before the honest move is "add a provider," stated in the open.
- What the person needs on a phone: the question, the pin, the refusal. Everything else may collapse. Those three may not.

---

*GOAT test applied to this document:* a serious evidence-minded researcher should recognize the refusal rules, the pin, and the falsifier as the actual job, and should recognize that most "AI research" products skip them because they feel slower. If a later edit makes this read like a feature tour, throw that edit out.
