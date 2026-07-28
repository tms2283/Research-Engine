# Update Instructions

## Local Update Flow

1. Stop running app processes.
2. Back up data:
   - `npm run data:backup`
3. Pull/copy updated code into `L:\Website\DATABASE\schmoco-research-engine\v2`.
4. Install dependencies:
   - `npm install`
5. Build and validate:
   - `npm test`
   - `npm run build`
6. Start with production launcher:
   - `npm run start:local-prod`
7. Open `http://127.0.0.1:8787`.

## Data Path Notes

- Default data path: `.rcc-data` in the `v2` folder.
- Override with `RCC_DATA_DIR` in `.env`.
- Keep backups in `.rcc-backups` before major updates.

## If Something Breaks

- Use `docs/TROUBLESHOOTING.md`.
- Restore last backup:
  - `npm run data:restore -- <backup-folder>`
