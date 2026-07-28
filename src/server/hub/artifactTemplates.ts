import type { ArtifactType } from "../../shared/types";

export interface ArtifactTemplate {
  id: string;
  version: string;
  type: ArtifactType;
  label: string;
  description: string;
  defaultInstructions: string;
}

export const ARTIFACT_TEMPLATES: ArtifactTemplate[] = [
  {
    id: "report-standard",
    version: "1.0",
    type: "report",
    label: "Research Report",
    description: "Structured report with findings, evidence, and gaps.",
    defaultInstructions: "Write a structured research report with executive summary, key findings with [S#] citations, open questions, and recommended next sources."
  },
  {
    id: "summary-executive",
    version: "1.0",
    type: "summary",
    label: "Executive Summary",
    description: "Concise decision-focused synthesis.",
    defaultInstructions: "Produce an executive summary in bullet form. Lead with conclusions, then supporting evidence with inline [S#] citations."
  },
  {
    id: "briefing-policy",
    version: "1.0",
    type: "briefing",
    label: "Policy Briefing",
    description: "Brief for stakeholders with implications and risks.",
    defaultInstructions: "Create a policy briefing: context, evidence-backed claims, implications, risks, and what remains uncertain."
  },
  {
    id: "study-guide",
    version: "1.0",
    type: "study-guide",
    label: "Study Guide",
    description: "Concepts, definitions, and review questions.",
    defaultInstructions: "Build a study guide with key terms, concept explanations, comparison tables, and 5 review questions grounded in the sources."
  },
  {
    id: "comparison-matrix",
    version: "1.0",
    type: "comparison",
    label: "Source Comparison",
    description: "Compare claims and evidence across sources.",
    defaultInstructions: "Compare sources in a markdown table: claim, supporting source [S#], confidence, and conflicts."
  },
  {
    id: "timeline-events",
    version: "1.0",
    type: "timeline",
    label: "Evidence Timeline",
    description: "Chronological synthesis of dated evidence.",
    defaultInstructions: "Create a chronological timeline of events and claims with [S#] citations. Note uncertain dates explicitly."
  },
  {
    id: "flashcards-set",
    version: "1.0",
    type: "flashcards",
    label: "Flashcards",
    description: "Q&A cards for spaced review.",
    defaultInstructions: "Generate 10 flashcards as Q/A pairs grounded in the sources. End each answer with [S#] citations."
  },
  {
    id: "quiz-short",
    version: "1.0",
    type: "quiz",
    label: "Comprehension Quiz",
    description: "Short quiz with answer key.",
    defaultInstructions: "Write 8 multiple-choice questions with an answer key. Each question must cite supporting passage [S#]."
  },
  {
    id: "mind-map-outline",
    version: "1.0",
    type: "mind-map",
    label: "Mind Map Outline",
    description: "Hierarchical concept map in markdown.",
    defaultInstructions: "Produce a hierarchical mind-map outline using markdown headings and bullets with [S#] citations on leaf claims."
  },
  {
    id: "data-table",
    version: "1.0",
    type: "data-table",
    label: "Evidence Table",
    description: "Tabular extraction of entities and claims.",
    defaultInstructions: "Extract a markdown data table: entity/claim, value, source [S#], notes."
  },
  {
    id: "breakthrough-report",
    version: "1.0",
    type: "report",
    label: "Breakthrough Insight Report",
    description: "Cross-domain synthesis with hypotheses, bridges, tensions, and falsification tests.",
    defaultInstructions: "Format as a breakthrough research report: executive insight brief, cross-domain bridges, tensions, ranked hypotheses with falsification tests, field implications, and evidence gaps. Preserve all [S#] citations."
  }
];

export function getArtifactTemplate(templateId: string): ArtifactTemplate | undefined {
  return ARTIFACT_TEMPLATES.find((template) => template.id === templateId);
}

export function listArtifactTemplates(): ArtifactTemplate[] {
  return ARTIFACT_TEMPLATES;
}
