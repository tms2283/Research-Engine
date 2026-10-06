import { getDb } from "../db/index";
import { hybridSearch } from "./retrieval";
import { listFlashcardDeck } from "./learningReview";
import { listGraphNodes } from "./graph";

export interface UnderstandingTopic {
  topic: string;
  libraryScore: number;
  masteryScore: number;
  passageHits: number;
  flashcardCount: number;
  recommendation: "study" | "research" | "maintain" | "explore";
  rationale: string;
}

export interface UnderstandingMeterReport {
  projectId: string;
  topics: UnderstandingTopic[];
  summary: {
    totalPassages: number;
    totalSources: number;
    totalFlashcards: number;
    averageLibraryScore: number;
    averageMasteryScore: number;
  };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((token) => token.length > 2);
}

function overlapScore(a: string, b: string): number {
  const aTokens = new Set(tokenize(a));
  const bTokens = tokenize(b);
  if (!aTokens.size || !bTokens.length) return 0;
  let hits = 0;
  for (const token of bTokens) {
    if (aTokens.has(token)) hits += 1;
  }
  return hits / bTokens.length;
}

function flashcardMastery(repetitions: number, easeFactor: number): number {
  if (repetitions <= 0) return 0.1;
  const repScore = Math.min(1, repetitions / 5);
  const easeScore = clamp01((easeFactor - 1.3) / 1.7);
  return clamp01(repScore * 0.7 + easeScore * 0.3);
}

function recommend(library: number, mastery: number): { recommendation: UnderstandingTopic["recommendation"]; rationale: string } {
  if (library >= 0.55 && mastery < 0.45) {
    return { recommendation: "study", rationale: "Your library has material on this topic, but recall is still weak — review flashcards or re-read passages." };
  }
  if (library < 0.35 && mastery < 0.5) {
    return { recommendation: "research", rationale: "Thin library coverage — run Search or Auto Research to gather sources first." };
  }
  if (library >= 0.55 && mastery >= 0.55) {
    return { recommendation: "maintain", rationale: "Solid coverage and recall — spaced review is enough for now." };
  }
  return { recommendation: "explore", rationale: "Moderate coverage — deepen with Insight Lab or targeted reading." };
}

async function collectTopics(projectId: string): Promise<string[]> {
  const db = getDb();
  const sourceTitles = db.prepare(`
    select title from sources where project_id = ? order by updated_at desc limit 8
  `).all(projectId) as Array<{ title: string }>;

  const conceptNodes = listGraphNodes(projectId)
    .filter((node) => node.kind === "concept" || node.kind === "claim")
    .slice(0, 8)
    .map((node) => node.label);

  const topics = [...new Set([
    ...sourceTitles.map((row) => row.title.trim()).filter(Boolean),
    ...conceptNodes.map((label) => label.trim()).filter(Boolean)
  ])];

  return topics.slice(0, 10);
}

export async function buildUnderstandingMeter(projectId: string): Promise<UnderstandingMeterReport> {
  const db = getDb();
  const passageCount = db.prepare("select count(*) as count from passages where project_id = ?").get(projectId) as { count: number };
  const sourceCount = db.prepare("select count(*) as count from sources where project_id = ?").get(projectId) as { count: number };
  const flashcards = listFlashcardDeck(projectId, 200);
  const topics = await collectTopics(projectId);

  const topicReports: UnderstandingTopic[] = [];

  for (const topic of topics) {
    const searchHits = await hybridSearch({ projectId, query: topic, limit: 12 });
    const libraryScore = clamp01(searchHits.length / 8);
    const relatedCards = flashcards.filter((card) =>
      overlapScore(topic, card.front) > 0.2 || overlapScore(topic, card.back) > 0.2
    );
    const masteryScore = relatedCards.length
      ? relatedCards.reduce((sum, card) => sum + flashcardMastery(card.scheduling.repetitions, card.scheduling.easeFactor), 0) / relatedCards.length
      : 0.15;
    const { recommendation, rationale } = recommend(libraryScore, masteryScore);
    topicReports.push({
      topic,
      libraryScore,
      masteryScore,
      passageHits: searchHits.length,
      flashcardCount: relatedCards.length,
      recommendation,
      rationale
    });
  }

  topicReports.sort((a, b) => (b.libraryScore - b.masteryScore) - (a.libraryScore - a.masteryScore));

  const averageLibraryScore = topicReports.length
    ? topicReports.reduce((sum, item) => sum + item.libraryScore, 0) / topicReports.length
    : 0;
  const averageMasteryScore = topicReports.length
    ? topicReports.reduce((sum, item) => sum + item.masteryScore, 0) / topicReports.length
    : 0;

  return {
    projectId,
    topics: topicReports,
    summary: {
      totalPassages: Number(passageCount.count),
      totalSources: Number(sourceCount.count),
      totalFlashcards: flashcards.length,
      averageLibraryScore,
      averageMasteryScore
    }
  };
}
