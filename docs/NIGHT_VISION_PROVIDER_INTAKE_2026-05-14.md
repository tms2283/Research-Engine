# Night-Vision Provider Intake (Automated Pass)

Date: 2026-05-14

This pass used:

- local Playwright automation for docs-page inspection;
- existing provider registry/capability contracts;
- a new metadata-only low-visibility adapter for Ahmia.

Artifact captured:

- `output/qa/night-vision-doc-intake.json`

## Ready-Now vs Manual Matrix

| Provider | Current state | Can Codex automate now? | What still needs user action |
| --- | --- | --- | --- |
| Ahmia | Implemented metadata adapter (`low_visibility_index`) | Yes | Enable capability in provider settings (`discovery.ahmia.low_visibility_index.v1`) |
| Webz Dark Web API | Registered/planned | Partial | API key/account + provider-specific adapter auth wiring |
| DarkOwl | Registered/planned | Partial | Account/contract + API credentials/docs access |
| OnionEngine | Registered/planned | Partial | Account/pricing + API key and terms acceptance |
| Datastreamer | Registered/planned | Partial | Account/pricing + API key and endpoint docs access |

## What Was Automated In This Pass

1. Added live Playwright docs-intake capture JSON:
   - page title;
   - lightweight indicators (`hasApi`, `hasLogin`, `hasPricing`).
2. Implemented Ahmia metadata adapter in `low_visibility_index` class:
   - parses public Ahmia search results;
   - emits normalized locator records;
   - respects provider setting gate (`ahmia` capability must be enabled);
   - retains manual-review routing and non-clickable high-risk behavior from locator policy.

## Suggested Next Integrations (After Credentials)

1. Webz adapter (`low_visibility_index`):
   - metadata-only result envelope;
   - strict query limits + timeout;
   - manual-review default.
2. DarkOwl adapter (`low_visibility_index`):
   - account-backed API integration;
   - provider-specific provenance fields.
3. OnionEngine/Datastreamer adapters:
   - same metadata-only normalization contract;
   - explicit provider capability toggles default-disabled.

## Primary Sources Used

- Ahmia: <https://ahmia.fi/>
- Webz Dark Web API: <https://webz.io/products/dark-web-api/>
- DarkOwl API resources index: <https://support.darkowl.com/knowledge-base/api-resources?hsLang=en>
- OnionEngine: <https://onionengine.com/>
- Datastreamer: <https://www.datastreamer.io/>
