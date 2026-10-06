# Agent Substrate P1/P2 Completion Plan

> **For agentic workers:** Execute task-by-task; verify with `npm run lint` + `npm test` before claiming done.

**Goal:** Finish the agent-substrate plan: Concierge↔Research Line glue, glass-box log UI, OpenAPI+MCP export, job protocol, remaining agent tools.

**Architecture:** Keep Track A. Research Lines remain the coherence layer; agent tools are HTTP+schema discovery; MCP is a thin stdio wrapper over the same catalog. No POP / subscription-cockpit / CECA ports.

**Tech Stack:** Express, Zod 4, SQLite, Vitest, optional Node MCP stdio server in `scripts/` or `src/server/mcp/`.

---

## Tasks

1. Concierge: accept `researchLineId`, log turn, pin related passages
2. Agents UI: glass-box event log for selected line
3. `GET /agent/openapi.json` + `scripts/scholar-mcp.mjs` thin MCP server
4. Uniform job status/cancel for agent runs (+ document acquisition poll)
5. Diff helper on research-line pin/node mutations (already partial) + agent activity export
6. Tools: gap-close, understanding meter, MemoryLog-shaped export; optional cross-project link metadata
7. Verify + HANDOFF
