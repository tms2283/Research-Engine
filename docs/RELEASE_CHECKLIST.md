# Release Checklist

**Last verified:** 2026-07-17 — **GO for local-web deployment**

## Go / No-Go

| Decision | Result |
|---|---|
| **Release candidate** | **GO** — Track A local web app (`npm run build` + `npm run start` / `start:local-prod`) |
| Residual (non-blocking) | Broader ingestion format matrix / retrieval-config fixtures can continue post-ship; operator should `npm run data:backup` before live restores |

## 1) Verification

- [x] `npm run lint` PASS
- [x] `npm test -- --maxWorkers=2` — **232/232 PASS** (58 files)
- [x] `npm run build` PASS
- [x] `npm run build:server` PASS → `dist/server.cjs`
- [x] `npm run check:bundle` PASS — JS 779.4KB / CSS 66.1KB / largest 431.4KB
- [x] `npm audit --omit=dev` — **0 vulnerabilities**
- [x] `npm run qa:release-drills` PASS (backup/restore, prune-raw, upgrade, bounds)
- [x] `npm run qa:release-smoke` PASS (live restore rehearsal + clean-install)
- [x] `npm run qa:e2e` against local-prod on `:8787` — **52/52 PASS** (includes a11y baseline)
- [x] `npm run data:backup` PASS (operator backup written under `.rcc-backups/`)

## 2) Data Safety

- [x] Backup/restore round-trip (unit + live disposable copy)
- [x] Schema upgrade data preserve
- [x] `data:prune-raw` implemented — orphan-only default; `--include-referenced` + days for aged refs
- [x] Live restore rehearsal never mutates production `.rcc-data` after copy

## 3) Config + Providers

- [x] `.env.example` documents optional provider keys
- [x] Local-only path proven with cloud keys stripped in release smoke + e2e data dir
- [ ] Operator: copy `.env.example` → `.env` and set only keys you intentionally enable

## 4) Runtime Start

```powershell
cd L:\AIS\schmoco-research-engine\v2
npm run build
npm run start
# Open http://127.0.0.1:8787
# Or: npm run start:local-prod
```

- [x] API hosts built UI from `dist/web`
- [x] Clean-install creates `local_only` project, ingests text, searches, exports

## 5) Accessibility (deploy baseline)

- [x] Nav landmark `Workbench sections`
- [x] Active project labeled
- [x] Header icon controls named
- [x] More menu `role=menu` + Escape closes
- [x] ConfirmDialog: `aria-labelledby` / `aria-describedby`, Escape, initial focus

## Commands

```powershell
npm run predeploy          # build + bundle + test + drills + smoke
npm run qa:release-drills
npm run qa:release-smoke
npm run qa:e2e             # requires API on :8787
npm run data:backup
npm run data:prune-raw     # orphan-only
npm run data:prune-raw -- 45 --include-referenced
```
