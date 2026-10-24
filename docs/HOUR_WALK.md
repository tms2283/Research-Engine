# Hour walk — 2026-10-06

Local-only. No provider key. No live Gemini, Exa, Brave, or OmniDL call. The walk ran through the API and the test suite. Desktop and narrow screens were not opened. No browser driver was available.

| Step | Result |
| --- | --- |
| Project is local-only. Instrument `searchComplete` is false and `agentMayEgress` is false. | Passed |
| Ingest one local text. | Passed |
| Ask something the file answers. The answer cites `[S#]` and says a named model did not run. | Passed |
| Ask something the file does not answer. The desk says not in the sources and returns no related passages. A whole word is required, so "capitals" does not answer "capital". | Passed |
| Why this answer. The ask returns an audit id. The notebook can show query, passage ids, requested provider, actual provider, and whether egress was attempted. | API passed. The button was not clicked. |
| Source card. Orientation, access class, and warnings are on the drawer, and the audit loads when the card opens. | Helper passed. The drawer was not clicked. |
| Export one packet. It is a local briefing. Provider is `heuristic`. No model is called. | Passed |
| Switch projects and repeat the question. The other project does not receive the first project's text. | Passed |
| Disclaimer. It says this is not legal, medical, or financial advice, and that a citation trail can be incomplete. | Rendered in the test runner. Not shown in a browser. |
| Outside agent. Read `get_instrument`, ingest, search, run one panel, stop. `searchComplete` stays false. An unapproved or out-of-corpus ask is denied. | Passed |
| In-app six roles. They are a fixed script and do not choose tools. Scout's input carries the instrument and "Guided: propose, do not fetch, do not egress." A blocked provider call says Denied. | Passed |
| Insight. More than one selected method runs the thinking panel as separate artifacts. One method still uses synthesis. Breakthrough Mode stays its own button. | Wired. Not clicked. |
| Claim week on existing rows. Mint with pins, refuse an unpinned thesis, queue missing falsifiers and pins, a generating run cannot verify, self-verification stays rejected, one counter-argument does not change rung or status, preregistration after prose is retrospective, knowledge delta is a briefing, a rung change marks the dependency stale and regenerate writes a new version. | Passed |
| Embeddings. An unapproved configured provider stores `heuristic` and a deny row. The model name is stored only when that embedder actually returns it. The test used an injected embedder. | Passed |

`npm test`: 113 files / 567 tests, exit 0. `npm run lint` (`tsc --noEmit`) and `npm run build` exited 0.

Left flagged: replay ablation (N29). Not started: Auto Research, graph work, Concierge redesign.

## 2026-10-10 — Browser pass on the four unclicked rows

The 2026-10-06 table above is unchanged. This pass opened Chrome through Playwright against `http://127.0.0.1:5177` with the API on `http://127.0.0.1:8787`. Project: Demo: Research Starter Kit (`prj_AbIpCVIu68rm`), egress mode `local_only`, two ready text sources. Widths: 1280×800 and 390×844. No provider key was entered. Season 1 and the Claim-week rows were not run again.

Tree at the start of the pass, working copy, not a clean checkout of `d285d79`: HEAD `d285d7952f5b03f003a91ffea9bcb172b94b71eb`. SHA-256 of `git diff HEAD --binary` is `2e094fb4bcf317d19da2f23f29f64ec3c91d1ca0ef6d54c7fdbfb9a896895e93`. Untracked file hashes are in `07_PROGRESS_LOG.md` for this date. `NotebookSurface.tsx`, `LegalDisclaimer.tsx`, `ReaderSurface.tsx`, `App.tsx`, and `SourceDetailDrawer.tsx` are not in that diff. `insightEngine.ts` and `breakthroughComposer.ts` are, so the Insight results below are from the dirty tree.

| Row | Desktop 1280×800 | Narrow 390×844 |
| --- | --- | --- |
| Disclaimer | Visible under Ask. Text: "This is not legal, medical, or financial advice. A citation trail can be incomplete." Plus the local-first sentence and "Use of this tool is subject to your configured provider terms." | Same text, visible. Box inside the viewport. |
| Why this answer | Asked the renewable-energy question. Answer cited [S1] and [S2] and said a named model did not run. The button was enabled. The panel showed query, reason `chat_sources`, requested provider `gemini`, actual provider `local-fallback`, egress blocked `true`, provider call attempted `true`, passages `psg_8GkcL14xNXLu` and `psg_Gf6wyyRhooax`. The panel box started at y=794 on an 800px viewport, so most of it sits below the fold until scroll. | Same query, reason, providers, egress flags, and passage ids. The panel box fits in the 844px viewport. |
| Source card | Clicking "Renewable Energy Overview (Demo)" opened the Reader (`data-active-surface=reader`). The Reader shows the title, "primary source", and the passage. It does not show Orientation or Access. "Source info" is a button. Clicking it toasts `Source audit available in Settings — source src_rWMo…` and leaves `[aria-label="Source card"]` at count 0. `SourceDetailDrawer` is not mounted by the app. | Same click, same Reader, same toast, source-card count 0. |
| Insight | Heading "Breakthrough Workbench". More than one framework (the default three, plus two more checked) ran the thinking panel: toast "Each method is its own artifact. Adjudication stays unresolved." Panel shape `support_check`, adjudication unresolved, verification not_run. One method only (First Principles, mode Standard) did not open that panel. Toast "Insight synthesis complete". Mode chip `standard`. "Run proof-carrying breakthrough" is its own button. Clicking it toasted "Breakthrough Mode complete · 3 gaps · MethodRun mrun_H_H7oeAn0xM…". | Same panel toast and shape. One-method toast "Insight synthesis complete", mode chip `standard`, panel count 0. Breakthrough toasted "Breakthrough Mode complete · 3 gaps · MethodRun mrun_mXxJrGWXVO1…". The breakthrough button is visible. |

Source card is a written miss, not a pass. The drawer component and `sourceCardFacts` exist. No live click renders them.
