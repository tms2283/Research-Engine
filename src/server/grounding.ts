import { SearchResult } from "../shared/types";

export interface GroundingReport {
  isGrounded: boolean;
  totalCitations: number;
  invalidCitations: number[];
  unsupportedClaims: Array<{
    claim: string;
    citationIndex: number;
    /** Why the deterministic verifier rejected this citation, when known. */
    reason?: "contradiction" | "insufficient-overlap" | "semantic-contradiction" | "semantic-insufficient" | "verifier-unavailable";
  }>;
  score: number;
  /** Human-readable verifier provenance. Empty when no verifier warnings were raised. */
  warnings?: string[];
}

type UnsupportedClaim = GroundingReport["unsupportedClaims"][number];

const CONTRADICTORY_TERMS: ReadonlyArray<readonly [string, string]> = [
  ["increase", "decrease"],
  ["rise", "fall"],
  ["improve", "worsen"],
  ["higher", "lower"],
  ["more", "less"]
];

const NEGATION_TERMS = new Set(["not", "no", "never", "neither", "without", "lack", "lacks", "lacking"]);

/**
 * Validates that an AI-generated response follows citation rules and is grounded in provided passages.
 */
export function validateGrounding(text: string, passages: SearchResult[]): GroundingReport {
  const citations = Array.from(text.matchAll(/\[S(\d+)\]/g));
  const invalidCitations: number[] = [];
  const unsupportedClaims: UnsupportedClaim[] = [];
  const warnings: string[] = [];

  citations.forEach((match) => {
    const index = parseInt(match[1], 10) - 1;
    if (index < 0 || index >= passages.length) {
      invalidCitations.push(index + 1);
      warnings.push(`Citation [S${index + 1}] does not reference a provided passage.`);
    }
  });

  // Extract sentences with their citations
  const sentences = text.split(/(?<=[.!?])\s+/);
  sentences.forEach((sentence) => {
    const matches = Array.from(sentence.matchAll(/\[S(\d+)\]/g));
    matches.forEach((match) => {
      const index = parseInt(match[1], 10) - 1;
      if (index >= 0 && index < passages.length) {
        const passage = passages[index];
        const claim = sentence.replace(/\[S\d+\]/g, "").trim();
        const contradiction = findDeterministicContradiction(claim, passage.content);
        if (contradiction) {
          unsupportedClaims.push({ claim: sentence.trim(), citationIndex: index + 1, reason: "contradiction" });
          warnings.push(`Citation [S${index + 1}] was rejected before overlap scoring: ${contradiction}`);
        } else if (!isSentenceGroundedInPassage(claim, passage.content)) {
          unsupportedClaims.push({ claim: sentence.trim(), citationIndex: index + 1, reason: "insufficient-overlap" });
        }
      }
    });
  });

  const totalCitations = citations.length;
  const validCount = totalCitations - invalidCitations.length - unsupportedClaims.length;
  const score = totalCitations === 0 ? 0 : Math.max(0, validCount / totalCitations);

  return {
    isGrounded: score > 0.8 && invalidCitations.length === 0,
    totalCitations,
    invalidCitations,
    unsupportedClaims,
    score,
    warnings
  };
}

/**
 * Reject explicit polarity reversals before lexical-overlap scoring. This is intentionally
 * narrow: a reversal is only reported when the same claim also shares a meaningful context
 * term with the passage, avoiding guesses about semantically similar but unrelated prose.
 */
function findDeterministicContradiction(claim: string, passage: string): string | null {
  const claimWords = normalizedWords(claim);
  const passageWords = normalizedWords(passage);
  const claimSet = new Set(claimWords);
  const passageSet = new Set(passageWords);

  for (const [left, right] of CONTRADICTORY_TERMS) {
    const reversed =
      (claimSet.has(left) && !claimSet.has(right) && passageSet.has(right) && !passageSet.has(left)) ||
      (claimSet.has(right) && !claimSet.has(left) && passageSet.has(left) && !passageSet.has(right));
    if (reversed && hasSharedContext(claimSet, passageSet, new Set([left, right]))) {
      return `the claim and passage use opposite directions (${left}/${right}) in the same context`;
    }
  }

  const claimNegated = negatedPredicates(claimWords);
  const passageNegated = negatedPredicates(passageWords);
  for (const predicate of claimSet) {
    if (
      claimNegated.has(predicate) !== passageNegated.has(predicate) &&
      hasSharedContext(claimSet, passageSet, new Set([predicate]))
    ) {
      return `the claim and passage reverse the negation of "${predicate}"`;
    }
  }

  return null;
}

function normalizedWords(text: string): string[] {
  return text
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.map(normalizeWord)
    .filter(Boolean) ?? [];
}

function normalizeWord(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("es") && word.length > 4) return word.slice(0, -1);
  if (word.endsWith("s") && word.length > 3) return word.slice(0, -1);
  return word;
}

function negatedPredicates(words: string[]): Set<string> {
  const predicates = new Set<string>();
  words.forEach((word, index) => {
    if (wordWeight(word) <= 0.5) return;
    if (NEGATION_TERMS.has(words[index - 1] ?? "") || NEGATION_TERMS.has(words[index - 2] ?? "")) {
      predicates.add(word);
    }
  });
  return predicates;
}

function hasSharedContext(claimWords: Set<string>, passageWords: Set<string>, excluded: Set<string>): boolean {
  for (const word of claimWords) {
    if (!excluded.has(word) && wordWeight(word) > 0.5 && passageWords.has(word)) return true;
  }
  return false;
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
  const warnings = [...(report.warnings ?? [])];
  const reviewableClaims = report.unsupportedClaims.slice(0, 5);
  const unreviewedClaims = report.unsupportedClaims.slice(5);
  for (const item of reviewableClaims) {
    // A deterministic contradiction is a fail-closed finding. An LLM cannot override it.
    if (item.reason === "contradiction") {
      stillUnsupported.push(item);
      continue;
    }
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
      // The prompt constrains replies to YES/NO. Anything else is ambiguous and stays rejected.
      if (answer !== "YES") {
        stillUnsupported.push(item);
        warnings.push(`LLM review did not unambiguously confirm citation [S${item.citationIndex}]; it remains unsupported.`);
      }
    } catch {
      stillUnsupported.push(item);
      warnings.push(`LLM review failed for citation [S${item.citationIndex}]; it remains unsupported.`);
    }
  }

  // Bound LLM work without accidentally treating unreviewed claims as supported.
  if (unreviewedClaims.length > 0) {
    stillUnsupported.push(...unreviewedClaims);
    warnings.push(`${unreviewedClaims.length} unsupported citation(s) exceeded the LLM review limit and remain unsupported.`);
  }

  const validCount = report.totalCitations - report.invalidCitations.length - stillUnsupported.length;
  const score = report.totalCitations === 0 ? 0 : Math.max(0, validCount / report.totalCitations);

  return {
    isGrounded: score > 0.8 && report.invalidCitations.length === 0,
    totalCitations: report.totalCitations,
    invalidCitations: report.invalidCitations,
    unsupportedClaims: stillUnsupported,
    score,
    warnings
  };
}

interface CitedClaim {
  claim: string;
  citationIndex: number;
}

function citedClaims(text: string, passageCount: number): CitedClaim[] {
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    const claim = sentence.replace(/\[S\d+\]/g, "").trim();
    return Array.from(sentence.matchAll(/\[S(\d+)\]/g))
      .map((match) => ({ claim: sentence.trim(), citationIndex: Number(match[1]) }))
      .filter((item) => item.citationIndex >= 1 && item.citationIndex <= passageCount && claim.length > 0);
  });
}

/**
 * Reviews every valid citation through a semantic verifier. Unlike the legacy
 * refinement helper, lexical matches are not presumed supported. Only the
 * exact token SUPPORTED passes; ambiguity, errors, limits, and contradictions
 * fail closed.
 */
export async function verifyGroundingEntailment(
  text: string,
  passages: SearchResult[],
  options: {
    llmVerify: (prompt: string) => Promise<string | null>;
    maximumClaims?: number;
  }
): Promise<GroundingReport> {
  const deterministic = validateGrounding(text, passages);
  const warnings = [...(deterministic.warnings ?? [])];
  const deterministicByCitation = new Map<string, UnsupportedClaim>();
  for (const unsupported of deterministic.unsupportedClaims) {
    deterministicByCitation.set(`${unsupported.citationIndex}\u0000${unsupported.claim}`, unsupported);
  }
  const claims = citedClaims(text, passages.length);
  const maximumClaims = Math.max(1, Math.min(50, Math.floor(options.maximumClaims ?? 12)));
  const unsupportedClaims: UnsupportedClaim[] = [];

  for (let index = 0; index < claims.length; index += 1) {
    const item = claims[index];
    const deterministicFailure = deterministicByCitation.get(`${item.citationIndex}\u0000${item.claim}`);
    if (deterministicFailure?.reason === "contradiction") {
      unsupportedClaims.push(deterministicFailure);
      continue;
    }
    if (index >= maximumClaims) {
      unsupportedClaims.push({ ...item, reason: "verifier-unavailable" });
      continue;
    }
    const passage = passages[item.citationIndex - 1];
    const prompt = [
      "Classify whether the passage entails the claim.",
      "Reply with exactly one token: SUPPORTED, CONTRADICTED, or INSUFFICIENT.",
      "Do not use plausibility or outside knowledge. Direction, scope, population, time, quantity, and negation must match.",
      "",
      `Claim: ${item.claim.replace(/\[S\d+\]/g, "").trim()}`,
      "",
      `Passage: ${passage.content.slice(0, 1800)}`
    ].join("\n");
    try {
      const answer = (await options.llmVerify(prompt))?.trim().toUpperCase() ?? "";
      if (answer === "SUPPORTED") continue;
      if (answer === "CONTRADICTED") {
        unsupportedClaims.push({ ...item, reason: "semantic-contradiction" });
        warnings.push(`Semantic verifier found citation [S${item.citationIndex}] contradicts its claim.`);
      } else if (answer === "INSUFFICIENT") {
        unsupportedClaims.push({ ...item, reason: "semantic-insufficient" });
      } else {
        unsupportedClaims.push({ ...item, reason: "verifier-unavailable" });
        warnings.push(`Semantic verifier returned an ambiguous result for citation [S${item.citationIndex}].`);
      }
    } catch {
      unsupportedClaims.push({ ...item, reason: "verifier-unavailable" });
      warnings.push(`Semantic verifier failed for citation [S${item.citationIndex}].`);
    }
  }
  if (claims.length > maximumClaims) {
    warnings.push(`${claims.length - maximumClaims} citation claim(s) exceeded the semantic-verification budget and remain unsupported.`);
  }
  const validCount = deterministic.totalCitations - deterministic.invalidCitations.length - unsupportedClaims.length;
  const score = deterministic.totalCitations === 0 ? 0 : Math.max(0, validCount / deterministic.totalCitations);
  return {
    isGrounded: score > 0.8 && deterministic.invalidCitations.length === 0,
    totalCitations: deterministic.totalCitations,
    invalidCitations: deterministic.invalidCitations,
    unsupportedClaims,
    score,
    warnings
  };
}
