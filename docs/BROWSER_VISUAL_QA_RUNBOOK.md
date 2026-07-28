# Browser Visual QA Runbook

Date: 2026-05-12

## Goal

Capture reproducible viewport screenshots for core UI sanity checks before packaging.

## Local Server

```powershell
npx vite --host 127.0.0.1 --port 4173
```

## Capture Script

Use Playwright to capture desktop and mobile screenshots:

- URL: `http://127.0.0.1:4173/`
- Desktop viewport: `1440x900`
- Mobile profile: `Pixel 7`

## Artifacts

Saved under `output/qa/`:

- `workbench-desktop-1440x900.png`
- `workbench-mobile-pixel7.png`

## Quick Visual Checklist

- App shell renders (header, left rail, center surface, right pane).
- No major text overflow/clipping at default zoom.
- No overlapping control clusters in top toolbar.
- Mobile screenshot still shows usable navigation and no severe clipping.
