# /user Session Findings — Research Workbench v2
**Date:** 2026-07-06  
**URL:** http://127.0.0.1:5179  
**Mode:** Live browser pass + stress test (Stages 1, 2, 2b — observation only)

---

## Stage 1 — First-Time User

| ID | Severity | Finding |
|----|----------|---------|
| F-01 | **critical** | Clicking **Try demo project** every time creates a **new** "Demo: Research Starter Kit" — after repeated QA runs the welcome screen shows **30+ identical project cards**. Users cannot tell which demo to open. |
| F-02 | **high** | Welcome copy says *"You don't have any projects yet"* only until the project list loads; then the screen flips to **Your Projects** with a wall of duplicates — feels broken and untrustworthy. |
| F-03 | **high** | **Project picker** (header combobox) lists duplicate names with no date or distinguishing label — impossible to pick the right project. |
| F-04 | **medium** | **Research loop** panel overlays the header on Reader; clicking **Graph** in the nav was **intercepted** — user must dismiss the guide or use hash URL to navigate. |
| F-05 | **medium** | **/** shortcut did not jump to Search when on Graph — it focused the graph view dropdown instead. Hint on Search says "Press / to focus search" but behavior is surface-dependent. |
| F-06 | **low** | Header nav shows a **horizontal scrollbar** — 12 tabs don't fit; discoverability suffers on desktop. |

### Main task (hello world) — PASS with friction
- Try demo → Search & Locate loads, demo project active, search returns 12+ hits including local library + Exa results.
- Reader opens from research loop shortcut; document and passage visible.

---

## Stage 2 — Returning User

| ID | Severity | Finding |
|----|----------|---------|
| F-07 | **high** | Reload preserves active project and surface (`#graph`, `#search`) — **good**. But project list pollution (F-01) makes "find my real project" painful on return. |
| F-08 | **medium** | Outputs on fresh demo shows **"No artifacts generated yet"** even though research loop step 4 can show "Report generated" for other projects — inconsistent expectations for demo. |
| F-09 | **medium** | Constellation view loads without error (post-fix) but banner says **0 cross-project bridges** with no guided next step ("link a project in the panel below"). |

### Returning task — PARTIAL PASS
- Same demo project reloads; sources and graph stats (32 nodes) persist.

---

## Stage 2b — Accessibility

| ID | Severity | Finding |
|----|----------|---------|
| F-10 | **medium** | Skip-to-main-content link present — **good**. |
| F-11 | **medium** | Graph constellation partner checkboxes are **readonly** in a11y tree — screen reader users may not know how to link projects. |
| F-12 | **low** | Many filter checkboxes on Graph are `readonly` — may block keyboard toggling. |
| F-13 | **low** | Depth Engine buttons show disabled with no inline reason until user highlights text (Reader). |

---

## Live pass — Constellation auto-link (requested)

| Check | Result |
|-------|--------|
| Demo load via Try demo | PASS (after ~4s) |
| Graph constellation view switch | PASS — no error toast, banner renders |
| Cross-project bridges | 0 (expected without linking partner project) |
| Prior #outputs blank page | NOT reproduced when project loaded; **may still occur** with no active project + hash route |

---

## What worked well
- Welcome gate disables nav until project selected
- Search → results → Add to project flow is clear
- Reader layout, research loop progress, and grounded search feel capable
- Graph intelligence panel is rich; constellation view switches cleanly after recent fixes

---

## Human visual/qualitative review recommended
- First impression warmth vs. overwhelm when project grid has 30+ cards
- Whether research loop should auto-dismiss after first completion
- Trust tone of "Exa semantic search active" badge for privacy-conscious users
