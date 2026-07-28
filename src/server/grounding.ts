import { SearchResult } from "../shared/types";

export interface GroundingReport {
  isGrounded: boolean;
  totalCitations: number;
  invalidCitations: number[];
  unsupportedClaims: Array<{ claim: string; citationIndex: number }>;
  score: number;
}

/**
 * Validates that an AI-generated response follows citation rules and is grounded in provided passages.
 */
export function validateGrounding(text: string, passages: SearchResult[]): GroundingReport {
  const citations = Array.from(text.matchAll(/\[S(\d+)\]/g));
  const invalidCitations: number[] = [];
  const unsupportedClaims: Array<{ claim: string; citationIndex: number }> = [];

  citations.forEach((match) => {
    const index = parseInt(match[1], 10) - 1;
    if (index < 0 || index >= passages.length) {
      invalidCitations.push(index + 1);
    }
  });

  // Extract sentences with their citations
  const sentences = text.split(/(?<=[.!?])\s+/);
  sentences.forEach((sentence) => {
    const match = sentence.match(/\[S(\d+)\]/);
    if (match) {
      const index = parseInt(match[1], 10) - 1;
      if (index >= 0 && index < passages.length) {
        const passage = passages[index];
        if (!isSentenceGroundedInPassage(sentence.replace(/\[S\d+\]/g, "").trim(), passage.content)) {
          unsupportedClaims.push({ claim: sentence.trim(), citationIndex: index + 1 });
        }
      }
    }
  });

  const totalCitations = citations.length;
  const validCount = totalCitations - invalidCitations.length - unsupportedClaims.length;
  const score = totalCitations === 0 ? 0 : Math.max(0, validCount / totalCitations);

  return {
    isGrounded: score > 0.8 && invalidCitations.length === 0,
    totalCitations,
    invalidCitations,
    unsupportedClaims,
    score
  };
}

/**
 * Heuristic check for grounding: does the passage contain significant overlap with the claim?
 * In a future step, this could be upgraded to an LLM-based verification.
 */
function isSentenceGroundedInPassage(sentence: string, passage: string): boolean {
  if (sentence.length < 20) return true; // Too short to verify reliably via heuristic

  const sentenceWords = new Set(sentence.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(w => wordWeight(w) > 0.5));
  const passageWords = new Set(passage.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/));

  if (sentenceWords.size === 0) return true;

  let matches = 0;
  sentenceWords.forEach((word) => {
    if (passageWords.has(word)) matches++;
  });

  const overlap = matches / sentenceWords.size;
  return overlap >= 0.4; // Require 40% significant word overlap
}

function wordWeight(word: string): number {
  if (word.length <= 3) return 0.1;
  const common = new Set(["about", "after", "again", "also", "and", "are", "because", "been", "between", "both", "but", "can", "could", "does", "for", "from", "has", "have", "into", "its", "more", "not", "that", "the", "their", "there", "these", "this", "through", "was", "were", "when", "where", "which", "while", "with", "would", "your"]);
  if (common.has(word)) return 0.2;
  return 1.0;
}

/**
 * Re-evaluate heuristic unsupported claims with an optional LLM verifier (Gemini when configured).
 */
export async function refineGroundingReport(
  report: GroundingReport,
  passages: SearchResult[],
  options?: { llmVerify?: (prompt: string) => Promise<string | null> }
): Promise<GroundingReport> {
  if (!options?.llmVerify || report.unsupportedClaims.length === 0) {
    return report;
  }

  const stillUnsupported: GroundingReport["unsupportedClaims"] = [];
  for (const item of report.unsupportedClaims.slice(0, 5)) {
    const passage = passages[item.citationIndex - 1];
    if (!passage) {
      stillUnsupported.push(item);
      continue;
    }
    const prompt = [
      "Does the passage support the claim? Reply with YES or NO only.",
      "",
      `Claim: ${item.claim.replace(/\[S\d+\]/g, "").trim()}`,
      "",
      `Passage [S${item.citationIndex}]: ${passage.content.slice(0, 900)}`
    ].join("\n");
    try {
      const answer = (await options.llmVerify(prompt))?.trim().toUpperCase() ?? "";
      if (!answer.startsWith("YES")) {
        stillUnsupported.push(item);
      }
    } catch {
      stillUnsupported.push(item);
    }
  }

  const validCount = report.totalCitations - report.invalidCitations.length - stillUnsupported.length;
  const score = report.totalCitations === 0 ? 0 : Math.max(0, validCount / report.totalCitations);

  return {
    isGrounded: score > 0.8 && report.invalidCitations.length === 0,
    totalCitations: report.totalCitations,
    invalidCitations: report.invalidCitations,
    unsupportedClaims: stillUnsupported,
    score
  };
}
