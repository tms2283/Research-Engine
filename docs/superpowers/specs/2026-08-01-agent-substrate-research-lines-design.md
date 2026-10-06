# Design — Agent Substrate + Research Lines (Scholar Track A)

**Date:** 2026-08-01  
**Status:** P0 shipped; P1/P2 substrate items shipped 2026-08-01 (MCP thin bridge + OpenAPI route; full Cockpit WS deferred)  
**Scope:** Track A only (`docs/TRACK_A_BOUNDARY.md`)

---

## 0. Critical assessment (no cheerleading)

### What you asked for
Implement the full AI-extension tool list **and** deepen POP + Agent Cockpit into Scholar’s multi-step scratchpad / coherence layer.

### What is actually true in the corpus

| Source | Status | What transfers to Scholar |
|---|---|---|
| **POP** (`X:\PROJECTS\Projects\POP_APP`) | ~30% of a separate annotation product (Core+Studio; web extension unfinished). Concept is strong; full port is a second app. | **Anchor** (bound evidence handles), **model–projection duality** (one truth, many views), honest degraded states, propose/dispose, idempotent conduit intents |
| **Agent Cockpit design** (`agent_cockpit_design.md`) | Spec for AIFS glass-box UI (scratchpad nodes, traces, LangGraph). Not a finished Scholar feature. | Typed scratchpad nodes, glass-box visibility, human↔agent shared whiteboard |
| **Subscription cockpit** (Electron roundtable + filesystem broker) | Separate product for web-subscription AI handoffs | Do **not** merge into Scholar |
| **SCF Scratchpad** | Markdown live log for multi-agent ops | Session log pattern; not a research knowledge model |
| **CECA cockpit** | Experimental research kernel UI | Wait for HTTP; do not couple |
| **Scholar today** | Concierge, graph, FSRS, agent_runs stubs, selections/notes | Trust kernel + persistence already exist; missing is the **agent-facing contract** and a **durable working set** |

### Hard judgment

1. **“Implement all of them” in one pass is not quality work.** Doing so produces thin stubs and false completion. P0 = substrate that makes the rest additive; P1/P2 follow.
2. **Porting POP into Scholar would be a category error.** POP’s hero is web-page anchoring. Scholar’s hero is project-grounded research. Import the *invariants*, not the PySide6/extension stack.
3. **A full LangGraph Cockpit is out of Track A for V1.** Scholar gets a **Research Line** (working set + views + glass-box log) that *can later* feed a Cockpit UI — not a second orchestrator.
4. Your multi-view idea (outline / todos / graph / pins) is correct **if** they are projections of one canonical line, not four competing stores. That is POP’s N1 applied to research.

---

## 1. Master concept for Scholar

### Research Line
A **Research Line** is a durable, project-scoped (optionally cross-project-linked) working set that keeps multi-step human+AI research coherent:

- **Pins** — evidence handles (`passage` | `claim` | `source` | `artifact` | `graph_node` | `note`) with short excerpts, not full blobs
- **Nodes** — scratchpad items: `goal`, `question`, `finding`, `todo`, `decision`, `gap`, `outline_item`, `message`
- **Views** — derived projections: `pins`, `outline`, `todos`, `gaps`, `log` (same data, different render)
- **Budget** — egress/autonomy envelope for agent work on this line
- **Log** — append-only glass-box events (tool calls, refusals, human edits)
- **Idempotency** — mutating intents carry `clientOpId`

**Operating contract (non-negotiable):**
> An external AI may plan and speak, but it may only *claim* what Scholar can ground, and it may only *persist* what Scholar accepts with provenance.

### What this is not
- Not POP’s web overlay
- Not the subscription-cockpit browser roundtable
- Not CECA’s experimental kernel
- Not a free-text chatbot scratchpad that becomes a second ungrounded knowledge base

---

## 2. Agent substrate (P0)

| Endpoint / artifact | Purpose |
|---|---|
| `GET /agent/capabilities` | Discovery card: tools, sync/job, egress needs, provider mode, broker health |
| `GET /agent/tools` | JSON Schema tool list generated from Zod contracts |
| `GET /projects/:id/agent-context` | Compact briefing: goals, coverage, gaps, due reviews, open lines |
| `POST /projects/:id/ask` (existing) + agent wrapper | Grounded ask with refuse semantics |
| `POST /projects/:id/verify-draft` | Validate agent-drafted text against project passages |
| Research Line CRUD + pin/node/log APIs | Working set |
| `Idempotency-Key` / `clientOpId` | Safe retries |
| `budget` on agent requests | Leash |

### P1 — shipped 2026-08-01
- `GET /agent/openapi.json` + `npm run agent:openapi` dump helper
- Thin MCP stdio bridge: `npm run mcp:scholar` (`scripts/scholar-mcp.mjs`)
- Uniform job poll/cancel for `agent_run`; acquisition health envelope
- Diff deltas on pin/node/gap-close/concierge attach
- Agents UI: Research Lines + glass-box log; Concierge line attach selector

### P2 — shipped (substrate) 2026-08-01
- Gap-close tool + Understanding Meter + MemoryLog-shaped export in agent catalog
- Cross-project `linkedProjectIds` metadata on Research Lines
- Still deferred: full WebSocket Cockpit/trace timeline, POP port, subscription cockpit, CECA adapters

---

## 3. Data model (SQLite)

```
research_lines
  id, project_id, title, status (active|paused|archived),
  goal, budget_json, metadata_json, created_at, updated_at

research_line_pins
  id, line_id, ref_kind, ref_id, excerpt, citation_label,
  rank, pinned_by (user|agent|tool), client_op_id, created_at

research_line_nodes
  id, line_id, kind, content, status, parent_id, rank,
  source (user|agent|tool|system), weight, links_json, tags_json,
  client_op_id, created_at, updated_at

research_line_events
  id, line_id, kind, message, payload_json, created_at

agent_idempotency
  client_op_id, project_id, operation, result_json, created_at
```

Pin `ref_kind` resolution yields **AnchorHealth** analogue:
- `bound` — ref exists
- `missing` — ref deleted (honest; pin kept as ghost excerpt)
- never silent lie

---

## 4. Views (projections)

| View | Source |
|---|---|
| `pins` | pins ordered by rank |
| `outline` | nodes where kind=`outline_item` or `goal`/`question` tree |
| `todos` | nodes kind=`todo` with status |
| `gaps` | nodes kind=`gap` + optional graph structural gaps summary |
| `log` | events |
| `compact` | token-optimized pack for LLM context (handles + titles + statuses only) |

---

## 5. Relationship to existing Scholar surfaces

- **Concierge** can attach turns to an active Research Line (log + optional pin of related passages)
- **Graph** remains project graph; line pins may reference graph nodes
- **Agents surface** lists lines + runs; does not become LangGraph
- **Selections/notes** remain; pins can reference them

---

## 6. Success criteria (falsifiable)

- Agent can discover tools via capabilities without reading source
- `verify-draft` refuses ungrounded claims (fixture test)
- Research Line compact view stays under a documented token budget for N pins/nodes
- Idempotent pin create does not duplicate on retry
- Missing passage pin reports `missing`, not fabricated content
- `tsc --noEmit` + tests green

---

## 7. Explicit non-goals (this cut)

- Building POP Studio/extension inside Scholar
- Subscription cockpit (Electron roundtable — separate product; not the Clarity mental-health app)
- Full WebSocket trace timeline UI
- CECA/OWM providers
- Claiming “all AI-extension ideas shipped”

---

*This design is the gate. Implementation below follows P0 only.*
