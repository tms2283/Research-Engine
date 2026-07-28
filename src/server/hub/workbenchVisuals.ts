import { getResearchCards } from "../researchCards";
import {
  buildClaimEvidenceMatrixVisualSpec,
  buildConceptMapVisualSpec,
  buildLearningPathVisualSpec,
  buildSourceComparisonVisualSpec,
  buildSourceCoverageVisualSpec,
  buildSourceTimelineVisualSpec,
  listVisualSpecDefinitions,
  getSerendipityGraphVisualSpec as buildSerendipityGraphVisualSpec
} from "../visualSpecs";

export function getVisualSpecDefinitions() {
  return { visualSpecs: listVisualSpecDefinitions() };
}

export function getSourceCoverageVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceCoverageVisualSpec(cards.coverageCard, cards.sourceCards);
}

export function getConceptMapVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildConceptMapVisualSpec(cards.sourceCards);
}

export function getClaimEvidenceMatrixVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildClaimEvidenceMatrixVisualSpec(cards.claimCards, cards.sourceCards);
}

export function getLearningPathVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildLearningPathVisualSpec(cards.conceptCards);
}

export function getSourceComparisonVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceComparisonVisualSpec(cards.sourceCards);
}

export function getSourceTimelineVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceTimelineVisualSpec(cards.sourceCards);
}

export function getSerendipityGraphVisualSpec(projectId: string, reportId?: string) {
  return buildSerendipityGraphVisualSpec(projectId, reportId);
}
