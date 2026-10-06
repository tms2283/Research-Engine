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
