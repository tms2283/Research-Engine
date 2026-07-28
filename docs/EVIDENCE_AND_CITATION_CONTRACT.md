# Evidence And Citation Contract

Date: 2026-05-07

This document locks the evidence-quality contract for grounded answers, artifacts, claims, and visual outputs.

## Core Rule

Citation correctness is a product contract. The engine must not present unsupported factual synthesis as source-grounded output.

## Answer Contract

Every source-grounded answer should be shaped as:

```ts
interface GroundedAnswer {
  answer: string;
  evidence: Array<{
    sourceId: string;
    passageId?: string;
    selectionId?: string;
    citationLabel: string;
    supportKind: "direct" | "indirect" | "background" | "conflicting";
    excerpt: string;
  }>;
  uncertainty: string[];
  missingEvidence: string[];
  suggestedSearches: string[];
}
```

Rules:

- If no retrieved passage supports the answer, say the evidence is not found in current sources.
- Separate direct evidence, inference, uncertainty, and suggested next source searches.
- Every factual paragraph in a generated answer or artifact should have a citation or be labeled as inference/uncertainty.
- Citations must reference stored source, passage, or selection IDs.
- Do not fabricate citation handles.

## Retrieval Audit Contract

Every nontrivial grounded answer/artifact should eventually store:

- Query.
- Source scope.
- Retrieval configuration.
- Retrieved passage IDs.
- Scores/reasons.
- Provider/model metadata when used.
- Whether local fallback was used.

## Claim Review Semantics

Support status and confidence are separate.

- `supported`: direct current-source evidence supports the claim.
- `weak`: related evidence exists but is indirect, incomplete, low-quality, or overgeneralized.
- `unsupported`: current sources do not support the claim after challenge/search.
- `conflicting`: current sources contain plausible evidence on both sides.
- `needs_verification`: no completed review decision yet.

Confidence expresses confidence in the status assignment, not whether the claim is true.

## Evidence Review Reproducibility

Claim challenge/review should append records rather than overwrite previous review evidence. Store:

- Review question.
- Inclusion/exclusion criteria.
- Source scope.
- Retrieved passages.
- Final status decision.
- Provider/model metadata if used.
- Reviewer/user action where applicable.

Conflicts should show both evidence sets instead of forcing a winner.

## Visual Output Contract

Visual explanations are evidence-bearing artifacts when they make factual claims.

- Charts expose data tables and source trails.
- Timelines cite source/passage refs for dated events.
- Concept maps distinguish source-backed edges from inferred edges.
- Visual analogies label analogy parts separately from factual/evidence-backed parts.
- Infographics must preserve uncertainty and conflicting evidence.
- Stored visual specs should be renderable without another model call.

## Evaluation Minimum

Before release, create at least 10 small local evaluation projects with known answerable and unanswerable questions. Check:

- Expected evidence appears in top retrieved passages.
- Unsupported questions are refused.
- Citation IDs exist.
- Cited passages contain lexical or semantic support.
- Generated artifacts do not contain uncited factual paragraphs when sources are available.

## High-Level Decisions Now Closed

- The answer/evidence/citation semantics are settled.
- Lower-model implementation can add schemas, UI, storage, and tests from this contract.
- Escalate only for a new evidence status, cross-source contradiction semantics, or export format that could weaken citation traceability.
