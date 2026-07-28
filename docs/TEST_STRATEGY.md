# Golden Gauntlet Test Strategy: Research Workbench v2.0

## 1. System Profile
The Research Workbench is a single-tenant, local-first application built with React, Vite, and a Node.js API backend powered by `better-sqlite3`. 
**Risk Domain:** High. While single-tenant, it ingests arbitrary external data (PDFs, Web URLs), parses HTML, and communicates with local filesystem and third-party LLMs/Search APIs.

## 2. Core Prosecution Vectors
*   **SSRF (Server-Side Request Forgery):** As an ingestion engine, any URL fetch MUST be hardened against loopback and local network scanning.
*   **Data Integrity:** SQLite schema consistency and constraint validation (e.g., bundle import/export remapping).
*   **API Egress Integrity:** Provider settings must never leak keys; egress gates must be strictly enforced.
*   **Code Correctness:** TypeScript compilation and strict static typing must pass 100% to ensure refactor safety.
*   **Performance:** Client bundle sizes must remain under defined thresholds to ensure fast local-first performance.

## 3. Test Tools
*   **Static:** `tsc` (TypeScript), regex pattern scanning for SSRF vectors.
*   **Functional:** `vitest` unit and integration suites.
*   **Performance:** Custom bundle budget checks (`check-bundle-budget.mjs`).