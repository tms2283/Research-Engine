# Auto Research User Harness

Manual verification checklist for graph intelligence + auto-research flows.

## Prerequisites

```powershell
cd L:\AIS\schmoco-research-engine\v2
npm run dev
```

Open `http://127.0.0.1:5177`

## Flow A — Outline streaming

1. Select or create a project with at least one ingested source.
2. Navigate to **Auto Research** (`#auto-research`).
3. Enter topic: `brown sugar flavored oreos`
4. Preset: **Medium**, Smart Mode: **on**
5. Click **Generate Outline**
6. Confirm nodes appear incrementally with coverage percentages (SSE).
7. Reorder a node via drag handle or up/down arrows.
8. Add a per-node note and exclude one branch.

## Flow B — Smart run + report

1. Click **Start Auto Research** (autonomy: **Full** for unattended run).
2. Watch **Run progress** — each node should show skip / link / gap_fill.
3. When complete, open **Outputs** — verify `Auto Research: {topic}` report artifact.
4. Open report — confirm sections: Outline, Findings by Node, Source Manifest, Coverage Summary.

## Flow C — Graph intelligence cross-check

1. Open **Graph** — run sync if graph is empty.
2. Open **Insights** — run a short synthesis on the same topic.
3. Return to **Auto Research** — coverage scores should reflect workspace library hits.

## Flow D — Evidence trail

1. Open **Evidence** after a completed run.
2. Confirm **Export trail** lists the auto-research report artifact.
3. If conflicting claims exist, confirm **Conflict clusters** panel renders.

## Automated gates

```powershell
npm run lint
npm test
npm run build
npm run check:bundle
npm run qa:visual   # requires dev server on :5177
```

Expected screenshots in `output/qa/`:

- `workbench-desktop-1440x900.png`
- `workbench-mobile-pixel7.png`
- `auto-research-desktop-1440x900.png`
- `auto-research-mobile-pixel7.png`
