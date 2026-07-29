# Lower-tier model handoff — mechanical glue remaining

**Date:** 2026-07-29  
**Status:** Completed 2026-07-29 (lower-tier follow-through)

## Done

1. **Grounded-explain Concierge test** — `it.todo` replaced; thin-coverage escalation case added. Passage seeds include query tokens so FTS AND matching works with `"Tell me about tardigrades"`.
2. **Verification** — `npm run lint` PASS; `npm test` **276/276**; `npm run build` + `check:bundle` PASS (JS 790KB / CSS 69.7KB).
3. **Acquisition Broker → Concierge coverage** — RESEARCH path calls `probeAcquisitionBroker()` and annotates the `omnidl` tier honestly (`searched: false`; note offline vs reachable). Navigate still shows static “capture broker pending”.
4. **Gaps & bridges panel** — GraphSurface filter rail loads `api.graphMetrics` and lists top bridges + structural gaps.

## Still optional / manual

- Browser smoke: demo project → Concierge → explain / refuse / navigate. Not automated in this pass.
- Do not commit secrets or force-push.
