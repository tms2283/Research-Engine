# Search/Locator Capability Intake From Downloaded Document

Date: 2026-05-14

Source reviewed:

```text
C:\Users\tmsch\Downloads\Ultimate Internet Search Engine  Tools, APIs & Night-Vision Capabilities.md
```

This note translates the document into Research Workbench build-plan items. Claims in the downloaded document, especially pricing, API availability, legal statements, and current product status, must be verified from primary sources before implementation. The Workbench boundary remains unchanged: find, classify, rank, remember, and point. Do not add privileged access, target probing, circumvention, credential collection, or bulk retrieval behavior to Workbench.

## Useful Items To Add

### Surface Web Federation

Already represented:

- `Tavily`
- `Exa`
- `Brave`
- `Firecrawl`
- `You.com`

Add to provider evaluation queue:

- `Serper` as a low-cost Google SERP adapter candidate.
- `SerpAPI` as a broad multi-engine SERP adapter candidate, including Google Scholar.
- `DataForSEO` as a domain/SERP intelligence candidate.

Build-plan impact:

- Add provider-weighted federated search fanout with timeout budgets, provider-specific result confidence, and provider diversity ranking.
- Add per-provider quota/cost/latency metadata in the provider registry.
- Add result freshness metadata where the provider returns it.

### Historical And Archive Search

Add to `archive_catalog` and `archive_shadow` implementation plan:

- Internet Archive / Wayback CDX API for URL/domain snapshot lookup.
- Common Crawl URL Index API for broad historical URL discovery.
- Common Crawl Host Index as a later host-level metadata source.

Build-plan impact:

- Add metadata-only historical URL adapters.
- Store `firstSeen`, `lastSeen`, `snapshotTimestamp`, `mime`, and `statusCode` in `locatorHints`.
- Default these classes to `locator_only`, with user-chosen downstream retrieval for content.

### Academic And Specialized Literature

Already partially represented through academic discovery:

- arXiv
- Crossref

Add to provider evaluation queue:

- Semantic Scholar API
- PubMed / NCBI APIs
- Unpaywall API

Build-plan impact:

- Add `academic_metadata` or extend existing academic discovery provider definitions.
- Normalize DOI, PMID, arXiv ID, citation count, open-access URL, and source quality metadata.

### Public Infrastructure Metadata

Add to `public_host_metadata`, `certificate_catalog`, `infrastructure_history`, and `reputation_metadata` evaluation queue:

- Shodan
- Censys
- ZoomEye
- FOFA
- BinaryEdge
- Netlas
- SecurityTrails
- crt.sh
- IPinfo
- MaxMind
- GreyNoise

Build-plan impact:

- Implement metadata-only adapters. No active scanning.
- Return host/service/certificate/reputation facts as locator records, not as fetches.
- Add provider class policy defaults:
  - host/service metadata: `manual_review`
  - certificate catalogs: `locator_only`
  - reputation metadata: `manual_review`
  - infrastructure history: `locator_only`
- Add scope checks against authorized domains/IP ranges before showing high-risk infrastructure metadata.

### OSINT Orchestration

Add to external tool evaluation queue:

- SpiderFoot as the strongest candidate for a self-hosted public-metadata orchestration adapter.
- theHarvester, Recon-ng, Sherlock, and Maltego as prior-art or optional external integrations.

Build-plan impact:

- Prefer a SpiderFoot REST adapter over embedding its internals.
- Treat OSINT framework outputs as provider records with provenance, not as raw target fetches.
- Add graph export/import mapping later if a provider returns relationships.

### Query Operator Planning

The document reinforces the current query planner direction:

- `site:`
- `filetype:`
- `inurl:`
- `intitle:`
- `intext:`
- date/freshness filters where provider-supported

Build-plan impact:

- Add provider-aware operator packs only for legitimate public metadata and user-authorized scopes.
- Do not ship credential-hunting or contraband-oriented query packs.
- Keep potentially sensitive operator packs disabled by default and label them `manual_review`.

### Paste, Snippet, And Exposure Metadata

Add to `public_snippet_index` and `exposure_metadata` evaluation queue:

- GitHub Gists search
- HaveIBeenPwned API
- Pastebin/Pastepwn as manual-review only
- Commercial breach/exposure APIs only after legal and data-retention review

Build-plan impact:

- Do not store raw leaked values.
- Store only metadata: provider, breach/source name, date, exposed data categories, and redacted indicators.
- Require explicit authorized scope for email/domain/org exposure lookups.

### Dark Web / Low-Visibility Public Indexes

Add to `low_visibility_index` evaluation queue:

- DarkOwl API
- OnionEngine API
- Datastreamer dark web feeds
- Webz dark web API
- Ahmia public index

Build-plan impact:

- Prefer commercial/public index APIs over running Tor crawling infrastructure.
- Default results to `manual_review`.
- Add `legalRiskTags` or extend `riskTags` for categories such as contraband marketplace, stolen-data marketplace, malware marketplace, CSAM risk, violent-service solicitation, counterfeit documents/currency, and unknown high-risk listing.
- For high-risk categories, Workbench should point/warn, record provider metadata, and avoid clickable navigation or retrieval.

### Social, People, Image, And Biometric Search

Add to later-stage evaluation queue:

- Official APIs for Reddit, YouTube, X/Twitter, and LinkedIn where available.
- Google Custom Search or SERP adapters for indexed public social content.
- Lenso.ai, ProFaceFinder, Google Vision, Bing Visual Search, and KBY-AI as image/face candidates.

Build-plan impact:

- Add a separate consent/privacy gate before people or biometric search.
- Default face/person matching to disabled.
- Store only result metadata and similarity score, never biometric templates, unless a future privacy spec explicitly allows it.

### Blockchain And Financial Public Records

Add to new provider-class candidate:

- `blockchain_ledger_metadata`

Candidates:

- Etherscan
- Blockchain.com Explorer
- BlockCypher
- Chainalysis Reactor
- Arkham Intelligence

Build-plan impact:

- Add wallet/address/transaction locator mode for public ledger records.
- Store network, transaction hash, block, timestamp, counterparty address, labels/risk only when provider returns them.
- Default forensic/risk-scored providers to `manual_review`.

### Public Records And Government Data

Add to specialized source/provider evaluation:

- CourtListener as a preferable public API path over direct PACER dependence.
- OpenCorporates
- USAspending.gov
- SEC EDGAR

Build-plan impact:

- Add structured public-record adapters under `knowledge_graph` or a future `public_records_catalog`.
- Normalize identifiers: court docket IDs, company registration IDs, CIK, award IDs, and jurisdiction.

## Prioritized Build Plan

### Phase S1: Provider Registry Expansion

- [ ] Add provider metadata records for Serper, SerpAPI, DataForSEO, Semantic Scholar, PubMed, Unpaywall, Wayback CDX, Common Crawl, crt.sh, SecurityTrails, Shodan, Censys, HIBP, GitHub Gists, Etherscan, BlockCypher, OpenCorporates, USAspending, SEC EDGAR, DarkOwl, OnionEngine, Datastreamer, Webz, Ahmia, Lenso.ai, and ProFaceFinder.
- [ ] Add fields: provider class, official docs URL, auth type, cost/quota hints, data sensitivity, default handler, requires manual setup, and verification status.
- [ ] Add provider settings UI grouping for locator providers.

### Phase S2: Low-Risk Official/Public API Adapters

- [ ] Implement Wayback CDX adapter (`archive_catalog`, `archive_shadow`).
- [ ] Implement crt.sh adapter (`certificate_catalog`) without target fetching.
- [ ] Implement Semantic Scholar, PubMed, and Unpaywall adapters for academic metadata.
- [ ] Implement SEC EDGAR, USAspending, and OpenCorporates public-record adapters.
- [ ] Implement Etherscan and BlockCypher public ledger metadata adapters.

### Phase S3: Commercial/API-Key Metadata Adapters

- [ ] Implement Serper/SerpAPI/DataForSEO adapters after key setup.
- [ ] Implement Shodan/Censys/SecurityTrails/Netlas adapters as metadata-only, scoped, manual-review-friendly providers.
- [ ] Implement HIBP metadata-only exposure adapter with authorized-scope enforcement.
- [ ] Implement GitHub Gists metadata adapter using official GitHub search where possible.

### Phase S4: High-Risk Or Specialized Providers

- [ ] Evaluate SpiderFoot REST integration as an optional external orchestration adapter.
- [ ] Evaluate DarkOwl/OnionEngine/Datastreamer/Webz/Ahmia as low-visibility index adapters.
- [ ] Add high-risk category tagging and non-clickable warning behavior before enabling these providers.
- [ ] Evaluate image/face search providers only after consent/privacy guardrails are written.

### Phase S5: Query Planner And Ranking Improvements

- [ ] Add provider-native query builders instead of generic text rewrites where APIs support structured filters.
- [ ] Add entity extraction for domains, IPs, emails, wallet addresses, hashes, DOIs, CVEs, package names, and repository coordinates.
- [ ] Add provider diversity ranking and confidence explanation.
- [ ] Add saved search templates with disabled-by-default sensitive packs.

## Manual Download / Manual Setup List

These items were originally held for manual evaluation. After explicit user approval on 2026-05-14, open public repositories were cloned as shallow local reference copies only. They have not been installed, executed, wired into the app, or granted credentials.

### Downloaded Local Reference Repositories

Local cache root:

`L:\Website\DATABASE\schmoco-research-engine\v2\.rcc-data\search-locator-resources`

`.rcc-data` is git-ignored, so these downloads are local reference material and will not be committed with the app.

| Resource | Local folder | Branch | Pinned commit | Remote |
| --- | --- | --- | --- | --- |
| Crawl4AI | `crawl4ai` | `main` | `1debe5f5fcc1` | `https://github.com/unclecode/crawl4ai.git` |
| SpiderFoot | `spiderfoot` | `master` | `0f815a203afe` | `https://github.com/smicallef/spiderfoot.git` |
| Scrapy | `scrapy` | `master` | `2d007bc45084` | `https://github.com/scrapy/scrapy.git` |
| scrapy-playwright | `scrapy-playwright` | `main` | `2dd8f1c558a9` | `https://github.com/scrapy-plugins/scrapy-playwright.git` |
| Recon-ng | `recon-ng` | `master` | `c08acee0f846` | `https://github.com/lanmaster53/recon-ng.git` |
| theHarvester | `theHarvester` | `master` | `b030082a2340` | `https://github.com/laramies/theHarvester.git` |
| Sherlock | `sherlock` | `master` | `206068dc7842` | `https://github.com/sherlock-project/sherlock.git` |
| Pastepwn | `pastepwn` | `master` | `0239d71b005c` | `https://github.com/d-Rickyy-b/pastepwn.git` |
| TorBot | `TorBot` | `dev` | `abb44f69d44d` | `https://github.com/DedSecInside/TorBot.git` |
| crypto-tracer | `crypto-tracer` | `main` | `08fd797c0313` | `https://github.com/ruud-ctrl/crypto-tracer.git` |

Review posture:

- Treat all cloned tools as prior art/reference material until licenses, dependency posture, runtime behavior, and data handling are reviewed.
- Prefer metadata-only adapters and REST/CLI isolation over embedding these projects directly.
- Do not run crawler, low-visibility, paste, social, or account/person lookup tooling from Workbench without a separate product spec and guardrails.

### Integration Task Mapping (Plan/TODO Sync)

The downloaded repositories are now part of the implementation backlog as optional external adapters:

- SpiderFoot: first integration target for metadata-only orchestration (`manual_review` default).
- Crawl4AI: second integration target for public-page metadata extraction under strict crawl limits.
- Scrapy and scrapy-playwright: reusable external crawling stack candidate; integrate only through the external adapter framework, not direct embedding.
- theHarvester and Sherlock: optional adapters gated by authorized-scope checks.
- Recon-ng, Pastepwn, TorBot, crypto-tracer: disabled-by-default adapters pending additional policy and guardrail test coverage.

### Repositories / Local Tools

- [x] `unclecode/crawl4ai` - candidate LLM-friendly crawler; evaluate license, Windows support, and whether to use as CLI/service rather than embedding.
- [x] `smicallef/spiderfoot` - strong OSINT orchestrator candidate; evaluate REST API mode, module controls, license, and data retention.
- [x] `scrapy` and `scrapy-playwright` - prior art or Python-side crawler dependency; likely heavy for Workbench core.
- [x] `Recon-ng` - prior art / optional CLI integration only.
- [x] `theHarvester` - optional external metadata adapter for authorized domains.
- [x] `Sherlock` - optional username metadata adapter; privacy review required.
- [x] `d-Rickyy-b/pastepwn` - manual-review only; paste access/account constraints and sensitive data risk.
- [x] `TorBot` - prior art only unless a future low-visibility spec approves local Tor crawling.
- [x] `ruud-ctrl/crypto-tracer` - prior art for blockchain tracing; prefer official APIs first.

### API Keys / Accounts / Commercial Review

These were not downloaded or configured. They require accounts, API keys, commercial review, license review, or provider-specific terms review before implementation.

- Serper
- SerpAPI
- DataForSEO
- Shodan
- Censys
- ZoomEye
- FOFA
- BinaryEdge
- Netlas
- SecurityTrails
- IPinfo
- MaxMind
- GreyNoise
- HaveIBeenPwned
- DarkOwl
- OnionEngine enterprise API
- Datastreamer
- Webz
- Etherscan
- BlockCypher
- Chainalysis Reactor
- Arkham Intelligence
- Lenso.ai
- ProFaceFinder
- KBY-AI
- Google Vision / Bing Visual Search
- Apify / Bright Data
- Social platform APIs such as Reddit, YouTube, X/Twitter, and LinkedIn

## Safety And Product Guardrails

- Metadata-only by default for infrastructure, exposure, dark web, paste, social, people, and biometric providers.
- No raw sensitive-value collection.
- No target access or downloads from specialized locator adapters.
- No active scanning.
- No account-bound scraping without an explicit future spec.
- No dark-web local crawling in Workbench unless separately approved.
- High-risk locations should be visible as warnings and handoff metadata, not auto-opened links.
- Downstream tools can receive handoff payloads only after Workbench marks risk, handler recommendation, provider, provenance, and confidence.
