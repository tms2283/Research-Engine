# Stage 3 Proposals — Research Workbench v2
**Session:** research-workbench-v2__2026-07-06  
**Clustered by root cause. Awaiting approval in `approvals.md`.**

---

## Proposal 1 — Demo project sprawl (F-01, F-02, F-03, F-07)
**Severity:** critical  
**Root cause (user terms):** Every "Try demo" click makes another copy of the same project instead of opening the one you already have.

**Symptoms covered:**
- 30+ identical "Demo: Research Starter Kit" cards on welcome screen
- Project dropdown full of indistinguishable names
- "No projects yet" message contradicts the project wall after load

**Proposed fix (user-facing first):**
- **Try demo project** should open the **latest existing demo** if one exists, or create exactly one.
- Project picker should show **created date** (and maybe source count) beside duplicate names.
- Welcome screen should not claim "no projects" while projects are loading or listed.

**Technical hint:** `createDemoProject()` always inserts; add find-or-create by name prefix + `archivedAt IS NULL`, or idempotent demo seed.

**Risk:** low | **Reach:** every first-time and returning session

---

## Proposal 2 — Research loop blocks navigation (F-04)
**Severity:** medium  
**Root cause:** The onboarding "Research loop" card sits above the main nav and steals clicks.

**Symptoms covered:**
- Cannot click Graph/Outputs tabs while loop is open on Reader

**Proposed fix:**
- Auto-collapse loop after first dismiss, or lower z-index so header nav always wins.
- Pin dismiss state in `localStorage` per project.

**Risk:** low | **Reach:** all surfaces while loop visible

---

## Proposal 3 — Keyboard shortcut contract (F-05)
**Severity:** medium  
**Root cause:** `/` is bound globally but focuses whatever is focused on the current surface.

**Symptoms covered:**
- Pressing `/` on Graph focuses graph view dropdown, not Search

**Proposed fix:**
- Global `/` always routes to Search surface and focuses query input (unless typing in a text field).
- Update hint text if shortcut is Search-only.

**Risk:** low | **Reach:** power users

---

## Proposal 4 — Constellation discoverability (F-09, F-11)
**Severity:** medium  
**Root cause:** Constellation view works but users don't know how to get cross-project bridges.

**Symptoms covered:**
- "0 cross-project bridges" with no next step
- Partner checkboxes appear non-interactive to assistive tech

**Proposed fix:**
- When bridges = 0, show inline CTA: "Check a project below to link" with first checkbox focused.
- Remove `readonly` from constellation partner checkboxes; use proper `label` + `aria-describedby`.

**Risk:** low | **Reach:** Graph / constellation users

---

## Proposal 5 — Nav density (F-06)
**Severity:** low  
**Root cause:** 12 top-level tabs overflow horizontally.

**Proposed fix:**
- Group secondary surfaces under "More" or left rail only on desktop; keep 5–6 primary tabs visible.

**Risk:** medium (IA change) | **Reach:** all sessions

---

## Future Vault (defer)
- Demo artifact seeding so Outputs isn't empty on first demo open
- Empty-state when navigating to `#outputs` without active project (blank page guard)
