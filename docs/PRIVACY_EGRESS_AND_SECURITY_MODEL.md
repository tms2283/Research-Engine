# Privacy, Egress, And Security Model

Date: 2026-05-07

This document locks the high-level safety decisions for the Research Engine.

## Default Posture

The Research Engine is local-first. Local data stays local unless a user or project policy explicitly allows a provider call or remote fetch.

Provider secrets must never be written to exported bundles, project artifacts, activity logs, browser-visible payloads, or generated reports.

## Project Egress Modes

Every project should eventually have one of these modes:

- `local_only`: no source text or user content leaves the machine.
- `ask_each_time`: the Workbench asks before each provider call that sends source text.
- `allow_configured_providers`: configured providers may be used according to their capability policy.

Until the setting exists, implementation should behave as conservative `ask_each_time` for new source-text egress features and keep existing provider calls clearly documented.

## Provider Egress Gate

Before sending source text or selected user content to a provider, the engine must assemble an egress decision:

```ts
interface ProviderEgressDecision {
  projectId: string;
  providerId: string;
  capabilityId: string;
  destinationHost: string;
  sourceIds: string[];
  passageIds: string[];
  approximateBytes: number;
  policy: "allow" | "deny" | "ask";
  reason: string;
}
```

Logs may record provider ID, capability, byte count, source count, and decision. Logs must not include source text, prompts, API keys, raw provider responses containing source text, or private file paths.

## Remote Fetch Policy

Remote ingestion must use a hardened fetch wrapper before expanding crawl/site-search features:

- Allow only `http:` and `https:`.
- Block localhost, loopback, private ranges, link-local, multicast, reserved IPs, and metadata service addresses.
- Check redirects against the same rules.
- Enforce redirect limits, timeouts, content-length limits, and streamed byte limits.
- Store final URL, redirect count, content type, byte count, and extraction result.
- Record robots/terms status where crawl/site-search behavior is involved.

## File Upload Policy

- Store files only under the controlled data directory.
- Use extension allowlists plus magic/MIME sniffing where practical.
- Never execute uploaded files.
- Never pass uploaded file paths into shell commands.
- Treat original filenames as display metadata, not trusted paths.

## Secret Handling

- `.env` is acceptable for single-user local mode.
- Provider status may expose configured/not configured, model name, and capability, but never secret values.
- Project exports must exclude provider secrets.
- Logs and error messages must redact likely secret patterns.
- Previously tracked plaintext keys must be treated as exposed and rotated.

## User-Facing Disclosure

Settings should eventually show:

- Which features work offline.
- Which providers are configured.
- Which provider calls may send source text.
- What destination host each provider uses.
- The current project egress mode.

## High-Level Decisions Now Closed

- New remote fetch and provider features require policy gates.
- Security implementation can proceed from this model without another top-model pass.
- Escalate only if a provider requires ambiguous data handling, OAuth/account scopes, crawler terms interpretation, or cross-app secret storage.

## Amendment — 2026-10-24 (owner decision)

This amendment narrows the `local_only` definition above for two named paths. Everything else in this document stands.

1. **Web question research** (`src/server/hub/questionResearch.ts`) may send the *sanitized question text only* to the configured web-search provider in `local_only` projects. It must never send source text, passages, documents, or project notes.
2. **Subscription desk** (`POST /api/projects/:id/room/ask` → `askSubscription`) may send the typed question to an external CLI in any project only after the explicit per-click approval (`approved: true`), and must record an egress decision row.
3. **No other path** may send source text or user content off the machine in a `local_only` project.

Public web synthesis in `src/server/hub/concierge.ts` calls `makeEgressDecision` for `generation.auto.source_chat.v1` before `callCognition`. `remoteAllowed` is true only when that decision sets `externalAllowed`. A `local_only` project records a deny and stays on the local provider. An `allow_configured_providers` project sends the public prompt outward only when the caller sets `approved: true`. Checked 2026-10-29.
