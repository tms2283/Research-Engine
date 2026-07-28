# RISK REGISTER - Case 20260528-schmoco-refactor

| Risk Pattern | Evidence | Likelihood | Impact | Score | Prevention Directive |
|--------------|----------|------------|--------|-------|----------------------|
| **Schema/Data Drift** | New tables in schema.ts but unknown if local DB was migrated. | High | Critical | 12 | Verify DB migration status before finishing services. |
| **Verification Debt** | ~512 errors unaddressed. | 90%+ | Critical | 13 | Mandatory `tsc` check after every turn during repair. |
| **Duplicate Logic (Legacy vs Modular)** | `services.ts` still contains logic that seems to overlap with new modular services. | High | Moderate | 9 | Consolidate logic into `services/` and use `services.ts` only for orchestration/exports. |
| **Frontend/Backend Contract Mismatch** | Desync between `client/api.ts` and `shared/types.ts`. | PROVEN | Critical | 15 | Switch frontend to use `shared/types.ts` exclusively for core entities. |
