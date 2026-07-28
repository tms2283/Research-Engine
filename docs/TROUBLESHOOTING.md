# Troubleshooting

## App does not start

1. Run:
   - `npm install`
   - `npm run build`
2. Start API only:
   - `npm run start`
3. Start web dev only:
   - `npm run dev:web`

## Port already in use

Check listeners:

```powershell
Get-NetTCPConnection -LocalPort 5177,8787 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

Kill conflicting process or start on a different port using `PORT`.

## Provider calls failing

- Verify key names in `.env` match README.
- Test providers through `/api/providers/test`.
- Confirm egress mode and provider capability settings are enabled.

## Discovery returns little/no content

- Try `academic` mode and specific provider selection in Notebook.
- Ingest key URLs/PDFs manually for stronger grounding.
- Check network access and robots constraints.

## Build passes but runtime errors occur

- Remove stale output:
  - delete `dist/`
  - run `npm run build` again
- Recheck data schema:
  - start API once to run migrations

## Local data issues

- Backup before repair:
  - `npm run data:backup`
- Restore from backup:
  - `npm run data:restore -- <backup-folder>`
- Prune orphaned raw files:
  - `npm run data:prune-raw`

