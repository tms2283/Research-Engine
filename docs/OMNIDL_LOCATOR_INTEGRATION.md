# OmniDL Locator Integration

Date: 2026-05-13

Research Workbench exposes a locator endpoint for local AI agents, OmniDL, and security research tooling:

```http
POST /api/search/locate
```

The locator answers "where is this likely located?" It does not bypass access controls, exploit targets, authenticate, or download large/binary artifacts. It returns normalized locations and a recommended handler so downstream tools can decide the next step.

## Request

```json
{
  "projectId": "prj_optional_for_local_search",
  "query": "vendor advisory CVE-2026-1234 firmware download",
  "mode": "omni_locator",
  "intent": "vulnerability_research",
  "sourceMode": "web",
  "maxResults": 10,
  "includeExternal": true,
  "includeLocal": true,
  "authorizedScope": {
    "domains": ["example.com"],
    "products": ["Example Product"]
  }
}
```

## Modes

- `general`: broad Internet and local locator behavior.
- `omni_locator`: optimized for handoff to OmniDL or other retrieval tools.
- `security_research`: adds vulnerability/advisory/code/package tags and scope hints.

## Recommended Handlers

- `local_ingest`: Workbench can usually fetch/index this directly through its existing safe web/PDF ingestion path.
- `omni_dl`: likely large, binary, archive, media, dataset, or otherwise better handled by OmniDL.
- `locator_only`: useful pointer; Workbench already has it locally or should not fetch it automatically.
- `manual_review`: security-sensitive, auth-looking, credential-looking, exploit-reference, or ambiguous target.

## Response Notes

Every result includes:

- `url` and `canonicalUrl`
- `sourceType`
- `provider`
- `confidence`
- `recommendedHandler`
- `securityTags`
- `riskTags`
- `fetchCandidate`
- `accessPerformed: false`
- optional `localRefs` for already-indexed project passages

`accessPerformed` is always `false` for locator results. The endpoint may call search providers, but it does not fetch the target URL itself.

