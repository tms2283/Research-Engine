# LEARNING EVENT — Case 20260528-schmoco-refactor

- **project_context**: Research Workbench v2, TypeScript/Node.js stack, architectural refactor of discovery engine.
- **causal_graph**: `Refactor Intent -> Contract Expansion -> Contract Drift -> Mapper/UI Breakage`.
- **root_causes**: 
    - Contract Drift (PROVEN): Desync in core `Project`/`Source` interfaces.
    - Verification Bypass (PROVEN): Massive changes made without incremental `tsc` checks.
- **agent_reasoning_audit**: Decisions to proceed with non-atomic refactor scored 2/10.
- **hallucination_flags**: None found in code, but the `STATUS_REPORT` was slightly inaccurate regarding the *absence* of tables in schema.ts (they exist).
- **skill_misuse_log**: Refactor skill (presumably) failed to maintain integration points.
- **systemic_weaknesses**: Manual type re-declaration in frontend creates a high-friction maintenance surface.
- **predictive_risks**: Continuous desync unless frontend is wired directly to `shared/types.ts`.
- **upstream_improvements**:
    - **Prompt Enhancement**: Force "incremental verification" for refactors > 5 files.
    - **Verification Ritual**: Mandatory `tsc --noEmit` after any change to `src/shared/types.ts`.
- **metrics_snapshot**: 512 errors, 38 failing tests.
