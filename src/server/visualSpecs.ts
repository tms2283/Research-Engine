import type { ClaimCard, ConceptCard, CoverageCard, SourceCard } from "./researchCards";
import type { SupportStatus } from "../shared/types";

export interface VisualSpecNode {
  id: string;
  label: string;
  kind: "coverage" | "source" | "concept";
  weight: number;
  sourceRef?: string;
  citationHandle?: string;
  metadata: Record<string, unknown>;
}

export interface VisualSpecEdge {
  source: string;
  target: string;
  kind: "represents" | "appears_in" | "related_to" | "prerequisite";
  weight: number;
}

export interface VisualSpecAnnotation {
  kind: "coverage_gap" | "source_warning";
  label: string;
  detail: string;
  sourceRef?: string;
}

export interface SourceCoverageVisualSpec {
  specVersion: 1;
  visualType: "source_coverage_map";
  renderer: "rcc.sourceCoverageMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    sourceCount: number;
    readySourceCount: number;
    passageCount: number;
    tokenEstimate: number;
    kindDistribution: Record<string, number>;
    trustDistribution: Record<string, number>;
  };
}

export interface ConceptMapVisualSpec {
  specVersion: 1;
  visualType: "concept_map";
  renderer: "rcc.conceptMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    topConcepts: Array<{
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
    sourceCount: number;
    conceptCount: number;
  };
}

export interface ClaimEvidenceMatrixVisualSpec {
  specVersion: 1;
  visualType: "claim_evidence_matrix";
  renderer: "rcc.claimEvidenceMatrix.v1";
  title: string;
  claimRefs: string[];
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    statusColumns: Array<{ status: SupportStatus; count: number }>;
    rows: Array<{
      claimRef: string;
      claimText: string;
      supportStatus: SupportStatus;
      confidence: number;
      sourceRefs: string[];
      passageRefs: string[];
      evidenceCount: number;
    }>;
  };
}

export interface LearningPathVisualSpec {
  specVersion: 1;
  visualType: "learning_path";
  renderer: "rcc.learningPath.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    steps: Array<{
      stepNumber: number;
      conceptRef: string;
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
  };
}

export interface SourceComparisonVisualSpec {
  specVersion: 1;
  visualType: "source_comparison_table";
  renderer: "rcc.sourceComparisonTable.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    columns: string[];
    rows: Array<{
      sourceRef: string;
      source: string;
      kind: string;
      trust: string;
      status: string;
      passages: number;
      warnings: string[];
      keywords: string[];
    }>;
  };
}

export interface SourceTimelineVisualSpec {
  specVersion: 1;
  visualType: "source_timeline";
  renderer: "rcc.sourceTimeline.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: VisualSpecNode[];
  edges: VisualSpecEdge[];
  annotations: VisualSpecAnnotation[];
  data: {
    events: Array<{
      sourceRef: string;
      label: string;
      date: string;
      trustLabel: string;
      status: string;
    }>;
  };
}

export interface VisualSpecDefinition {
  visualType: SourceCoverageVisualSpec["visualType"] | ConceptMapVisualSpec["visualType"] | ClaimEvidenceMatrixVisualSpec["visualType"] | LearningPathVisualSpec["visualType"] | SourceComparisonVisualSpec["visualType"] | SourceTimelineVisualSpec["visualType"];
  renderer: SourceCoverageVisualSpec["renderer"] | ConceptMapVisualSpec["renderer"] | ClaimEvidenceMatrixVisualSpec["renderer"] | LearningPathVisualSpec["renderer"] | SourceComparisonVisualSpec["renderer"] | SourceTimelineVisualSpec["renderer"];
  label: string;
  intents: string[];
  requiredCards: string[];
  tokenSavingRole: string;
}

export function listVisualSpecDefinitions(): VisualSpecDefinition[] {
  return [
    {
      visualType: "source_coverage_map",
      renderer: "rcc.sourceCoverageMap.v1",
      label: "Source Coverage Map",
      intents: ["coverage_audit", "source_quality", "research_briefing"],
      requiredCards: ["coverageCard", "sourceCards"],
      tokenSavingRole: "Use instead of asking the model to summarize source readiness, trust mix, and coverage gaps from raw project state."
    },
    {
      visualType: "concept_map",
      renderer: "rcc.conceptMap.v1",
      label: "Concept Map",
      intents: ["explain_topic", "visual_analogy", "learning_path"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a compact source-grounded map of repeated concepts before generating diagrams or visual explanations."
    },
    {
      visualType: "claim_evidence_matrix",
      renderer: "rcc.claimEvidenceMatrix.v1",
      label: "Claim Evidence Matrix",
      intents: ["skeptical_review", "claim_check", "evidence_board"],
      requiredCards: ["claimCards", "sourceCards"],
      tokenSavingRole: "Use instead of asking the model to reconstruct claim status, evidence counts, and unsupported gaps from raw artifacts."
    },
    {
      visualType: "learning_path",
      renderer: "rcc.learningPath.v1",
      label: "Learning Path",
      intents: ["learning_path", "explain_topic", "study_guide"],
      requiredCards: ["conceptCards"],
      tokenSavingRole: "Use as an ordered concept sequence for explanations, diagrams, quizzes, and study guides without re-ranking raw passages."
    },
    {
      visualType: "source_comparison_table",
      renderer: "rcc.sourceComparisonTable.v1",
      label: "Source Comparison Table",
      intents: ["compare_sources", "source_quality", "research_briefing"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a compact comparison table for source trust, readiness, passage count, warnings, and keywords."
    },
    {
      visualType: "source_timeline",
      renderer: "rcc.sourceTimeline.v1",
      label: "Source Timeline",
      intents: ["timeline", "research_progress", "source_quality"],
      requiredCards: ["sourceCards"],
      tokenSavingRole: "Use as a deterministic source chronology for update/progress views without re-reading raw source records."
    }
  ];
}

export function buildSourceCoverageVisualSpec(coverage: CoverageCard, sources: SourceCard[]): SourceCoverageVisualSpec {
  return {
    specVersion: 1,
    visualType: "source_coverage_map",
    renderer: "rcc.sourceCoverageMap.v1",
    title: "Source Coverage Map",
    sourceRefs: sources.map((source) => source.sourceId),
    passageRefs: sources.flatMap((source) => source.passageIds),
    nodes: [
      {
        id: "coverage",
        label: "Coverage",
        kind: "coverage",
        weight: coverage.sourceCount,
        metadata: {
          sourceCount: coverage.sourceCount,
          readySourceCount: coverage.readySourceCount,
          passageCount: coverage.passageCount
        }
      },
      ...sources.map((source) => ({
        id: source.sourceId,
        label: source.title,
        kind: "source" as const,
        weight: Math.max(1, source.passageCount),
        sourceRef: source.sourceId,
        citationHandle: source.citationHandle,
        metadata: {
          kind: source.kind,
          trustLabel: source.trustLabel,
          status: source.status,
          wordCount: source.wordCount,
          passageCount: source.passageCount,
          warnings: source.warnings,
          keywords: source.keywords,
          identifiers: source.identifiers
        }
      }))
    ],
    edges: sources.map((source) => ({
      source: "coverage",
      target: source.sourceId,
      kind: "represents" as const,
      weight: source.trustLabel === "primary_source" ? 1 : 0.65
    })),
    annotations: [
      ...coverage.coverageGaps.map((gap) => ({
        kind: "coverage_gap" as const,
        label: gap.label,
        detail: gap.detail
      })),
      ...sources.flatMap((source) => source.warnings.map((warning) => ({
        kind: "source_warning" as const,
        label: warning.replace(/_/g, " "),
        detail: `${source.title} is marked ${warning.replace(/_/g, " ")}.`,
        sourceRef: source.sourceId
      })))
    ],
    data: {
      sourceCount: coverage.sourceCount,
      readySourceCount: coverage.readySourceCount,
      passageCount: coverage.passageCount,
      tokenEstimate: coverage.tokenEstimate,
      kindDistribution: coverage.kindDistribution,
      trustDistribution: coverage.trustDistribution
    }
  };
}

export function buildClaimEvidenceMatrixVisualSpec(claims: ClaimCard[], sources: SourceCard[]): ClaimEvidenceMatrixVisualSpec {
  const sourceIds = new Set(sources.map((source) => source.sourceId));
  const sourceRefs = unique(claims.flatMap((claim) => claim.sourceRefs).filter((sourceRef) => sourceIds.has(sourceRef)));
  const passageRefs = unique(claims.flatMap((claim) => claim.passageRefs));
  const rows = claims.map((claim) => ({
    claimRef: claim.claimId,
    claimText: claim.claimText,
    supportStatus: claim.supportStatus,
    confidence: claim.confidence,
    sourceRefs: claim.sourceRefs,
    passageRefs: claim.passageRefs,
    evidenceCount: claim.passageRefs.length || claim.citationRefs.length
  }));
  const statusColumns = unique(claims.map((claim) => claim.supportStatus)).map((status) => ({
    status,
    count: claims.filter((claim) => claim.supportStatus === status).length
  }));

  return {
    specVersion: 1,
    visualType: "claim_evidence_matrix",
    renderer: "rcc.claimEvidenceMatrix.v1",
    title: "Claim Evidence Matrix",
    claimRefs: claims.map((claim) => claim.claimId),
    sourceRefs,
    passageRefs,
    nodes: [
      ...claims.map((claim) => ({
        id: `claim:${claim.claimId}`,
        label: claim.claimText,
        kind: "concept" as const,
        weight: Math.max(0.1, claim.confidence),
        metadata: {
          supportStatus: claim.supportStatus,
          evidenceCount: claim.passageRefs.length || claim.citationRefs.length
        }
      })),
      ...sources.filter((source) => sourceRefs.includes(source.sourceId)).map((source) => ({
        id: `source:${source.sourceId}`,
        label: source.title,
        kind: "source" as const,
        weight: Math.max(1, source.passageCount),
        sourceRef: source.sourceId,
        citationHandle: source.citationHandle,
        metadata: {
          trustLabel: source.trustLabel,
          warnings: source.warnings
        }
      }))
    ],
    edges: claims.flatMap((claim) => claim.sourceRefs.map((sourceRef) => ({
      source: `claim:${claim.claimId}`,
      target: `source:${sourceRef}`,
      kind: "appears_in" as const,
      weight: claim.supportStatus === "supported" ? 1 : 0.55
    }))),
    annotations: claims
      .filter((claim) => !claim.passageRefs.length || claim.supportStatus === "needs_verification" || claim.supportStatus === "unsupported" || claim.supportStatus === "conflicting")
      .map((claim) => ({
        kind: "coverage_gap" as const,
        label: `${claim.supportStatus.replace(/_/g, " ")} claim`,
        detail: claim.passageRefs.length
          ? `${claim.claimText} needs review because it is marked ${claim.supportStatus.replace(/_/g, " ")}.`
          : `${claim.claimText} has no cited passage evidence.`
      })),
    data: {
      statusColumns,
      rows
    }
  };
}

export function buildLearningPathVisualSpec(concepts: ConceptCard[]): LearningPathVisualSpec {
  const ordered = [...concepts]
    .sort((left, right) =>
      right.sourceRefs.length - left.sourceRefs.length ||
      right.weight - left.weight ||
      left.label.localeCompare(right.label)
    )
    .slice(0, 10);
  const steps = ordered.map((concept, index) => ({
    stepNumber: index + 1,
    conceptRef: concept.conceptId,
    label: concept.label,
    sourceCount: concept.sourceRefs.length,
    passageCount: concept.passageRefs.length,
    weight: concept.weight
  }));

  return {
    specVersion: 1,
    visualType: "learning_path",
    renderer: "rcc.learningPath.v1",
    title: "Learning Path",
    sourceRefs: unique(ordered.flatMap((concept) => concept.sourceRefs)),
    passageRefs: unique(ordered.flatMap((concept) => concept.passageRefs)),
    nodes: ordered.map((concept) => ({
      id: concept.conceptId,
      label: concept.label,
      kind: "concept",
      weight: concept.weight,
      metadata: {
        sourceCount: concept.sourceRefs.length,
        passageCount: concept.passageRefs.length
      }
    })),
    edges: ordered.slice(0, -1).map((concept, index) => ({
      source: concept.conceptId,
      target: ordered[index + 1].conceptId,
      kind: "prerequisite" as const,
      weight: 0.8
    })),
    annotations: ordered.length < 3 ? [{
      kind: "coverage_gap",
      label: "Short learning path",
      detail: "Add more source material to build a richer concept sequence."
    }] : [],
    data: {
      steps
    }
  };
}

export function buildSourceComparisonVisualSpec(sources: SourceCard[]): SourceComparisonVisualSpec {
  return {
    specVersion: 1,
    visualType: "source_comparison_table",
    renderer: "rcc.sourceComparisonTable.v1",
    title: "Source Comparison Table",
    sourceRefs: sources.map((source) => source.sourceId),
    passageRefs: sources.flatMap((source) => source.passageIds),
    nodes: sources.map((source) => ({
      id: `source:${source.sourceId}`,
      label: source.title,
      kind: "source",
      weight: Math.max(1, source.passageCount),
      sourceRef: source.sourceId,
      citationHandle: source.citationHandle,
      metadata: {
        kind: source.kind,
        trustLabel: source.trustLabel,
        status: source.status,
        warnings: source.warnings
      }
    })),
    edges: [],
    annotations: sources.flatMap((source) => source.warnings.map((warning) => ({
      kind: "source_warning" as const,
      label: warning.replace(/_/g, " "),
      detail: `${source.title} has ${warning.replace(/_/g, " ")}.`,
      sourceRef: source.sourceId
    }))),
    data: {
      columns: ["source", "kind", "trust", "status", "passages", "warnings", "keywords"],
      rows: sources.map((source) => ({
        sourceRef: source.sourceId,
        source: source.title,
        kind: source.kind,
        trust: source.trustLabel,
        status: source.status,
        passages: source.passageCount,
        warnings: source.warnings,
        keywords: source.keywords.slice(0, 8)
      }))
    }
  };
}

export function buildSourceTimelineVisualSpec(sources: SourceCard[]): SourceTimelineVisualSpec {
  const ordered = [...sources].sort((left, right) => left.updatedAt.localeCompare(right.updatedAt) || left.title.localeCompare(right.title));
  return {
    specVersion: 1,
    visualType: "source_timeline",
    renderer: "rcc.sourceTimeline.v1",
    title: "Source Timeline",
    sourceRefs: ordered.map((source) => source.sourceId),
    passageRefs: ordered.flatMap((source) => source.passageIds),
    nodes: ordered.map((source) => ({
      id: `source:${source.sourceId}`,
      label: source.title,
      kind: "source",
      weight: Math.max(1, source.passageCount),
      sourceRef: source.sourceId,
      citationHandle: source.citationHandle,
      metadata: {
        updatedAt: source.updatedAt,
        trustLabel: source.trustLabel,
        status: source.status
      }
    })),
    edges: ordered.slice(0, -1).map((source, index) => ({
      source: `source:${source.sourceId}`,
      target: `source:${ordered[index + 1].sourceId}`,
      kind: "related_to" as const,
      weight: 0.5
    })),
    annotations: [],
    data: {
      events: ordered.map((source) => ({
        sourceRef: source.sourceId,
        label: source.title,
        date: source.updatedAt,
        trustLabel: source.trustLabel,
        status: source.status
      }))
    }
  };
}

export function buildConceptMapVisualSpec(sources: SourceCard[]): ConceptMapVisualSpec {
  const sourceRefs = sources.map((source) => source.sourceId);
  const passageRefs = sources.flatMap((source) => source.passageIds);
  const conceptRows = conceptSummaryRows(sources);
  const concepts = conceptRows.slice(0, 16);

  const sourceNodes: VisualSpecNode[] = sources.map((source) => ({
    id: `source:${source.sourceId}`,
    label: source.title,
    kind: "source",
    weight: Math.max(1, source.passageCount),
    sourceRef: source.sourceId,
    citationHandle: source.citationHandle,
    metadata: {
      trustLabel: source.trustLabel,
      status: source.status,
      keywords: source.keywords,
      passageCount: source.passageCount
    }
  }));

  const conceptNodes: VisualSpecNode[] = concepts.map((concept) => ({
    id: `concept:${concept.label}`,
    label: concept.label,
    kind: "concept",
    weight: concept.weight,
    metadata: {
      sourceCount: concept.sourceCount,
      passageCount: concept.passageCount
    }
  }));

  const edges = concepts.flatMap((concept) => {
    const matchingSources = sources.filter((source) => source.keywords.includes(concept.label));
    return matchingSources.map((source): VisualSpecEdge => ({
      source: `concept:${concept.label}`,
      target: `source:${source.sourceId}`,
      kind: "appears_in",
      weight: source.trustLabel === "primary_source" ? 1 : 0.7
    }));
  });

  return {
    specVersion: 1,
    visualType: "concept_map",
    renderer: "rcc.conceptMap.v1",
    title: "Concept Map",
    sourceRefs,
    passageRefs,
    nodes: [...conceptNodes, ...sourceNodes],
    edges,
    annotations: sources
      .filter((source) => source.warnings.length)
      .map((source) => ({
        kind: "source_warning" as const,
        label: `${source.title} warning`,
        detail: `${source.title} has ${source.warnings.map((warning) => warning.replace(/_/g, " ")).join(", ")}.`,
        sourceRef: source.sourceId
      })),
    data: {
      topConcepts: concepts,
      sourceCount: sources.length,
      conceptCount: concepts.length
    }
  };
}

function conceptSummaryRows(sources: SourceCard[]) {
  const counts = new Map<string, { label: string; sourceCount: number; passageCount: number; weight: number; firstSeen: number }>();
  let keywordOrder = 0;
  sources.forEach((source, sourceIndex) => {
    for (const keyword of source.keywords) {
      const label = keyword.toLowerCase().trim();
      if (!label) continue;
      const current = counts.get(label) ?? {
        label,
        sourceCount: 0,
        passageCount: 0,
        weight: 0,
        firstSeen: keywordOrder
      };
      current.sourceCount += 1;
      current.passageCount += source.passageCount;
      current.weight += 1;
      current.firstSeen = Math.min(current.firstSeen, keywordOrder);
      counts.set(label, current);
      keywordOrder += 1;
    }
  });

  return [...counts.values()]
    .sort((left, right) =>
      right.sourceCount - left.sourceCount ||
      right.passageCount - left.passageCount ||
      right.weight - left.weight ||
      left.firstSeen - right.firstSeen ||
      left.label.localeCompare(right.label)
    )
    .map(({ firstSeen: _firstSeen, ...row }) => row);
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}
