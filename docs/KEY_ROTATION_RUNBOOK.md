# API Key Rotation Runbook

Use this runbook whenever a credential may have been exposed (chat, commit, screenshot, logs, shared file).

## 1) Rotate at provider

For each impacted provider:

1. Revoke/delete the exposed key in the provider dashboard.
2. Create a replacement key.
3. Add the new key to local secrets storage (`.env` and/or configured secret manager).

Providers currently used by this app:

- Gemini (`GEMINI_API_KEY`, `GEMINI_API_KEYS`)
- Exa (`EXA_API_KEY`)
- Brave (`BRAVE_API_KEY`)
- Tavily (`TAVILY_API_KEY`)
- Firecrawl (`FIRECRAWL_API_KEY`)
- You.com (`YOU_API_KEY`)
- ElevenLabs (`ELEVENLABS_API_KEY`)

## 2) Invalidate old runtime state

1. Stop running API/web processes.
2. Clear shell environment that might still hold old values.
3. Restart services with updated secrets.

## 3) Verify with app probes

Run provider probes in Settings (or API):

- `POST /api/providers/test` per provider.
- `GET /api/providers/status` and confirm configured flags.

## 4) Audit repository and docs

1. Confirm keys are not in tracked files:
   - `rg "AIza|sk-|x-api-key|api_key|apikey|token" -n .`
2. Confirm `.env` is ignored by git.
3. If any key was committed, purge history and force-rotate again.

## 5) Post-incident checklist

- Record incident date, affected providers, and completed rotation.
- Re-run regression checks:
  - `npm test`
  - `npm run build`
