import { discoverAcademicIndexReport } from "../academicDiscovery";

export type ObscureAcademicTier =
  | "preprint"
  | "dissertation"
  | "niche_theory"
  | "forgotten"
  | "general_obscure";

interface TierConfig {
  sourceIds: string[];
  querySuffix: string;
  label: string;
  description: string;
}

const TIER_CONFIG: Record<ObscureAcademicTier, TierConfig> = {
  preprint: {
    sourceIds: ["arxiv", "semanticscholar", "crossref"],
    querySuffix: "preprint undercited unreviewed working paper",
    label: "Obscure preprints",
    description: "arXiv, Semantic Scholar, Crossref — favors early-stage and under-cited work"
  },
  dissertation: {
    sourceIds: ["core", "crossref", "doaj", "internet-archive"],
    querySuffix: "dissertation thesis PhD forgotten filetype:pdf",
    label: "Dissertations & theses",
    description: "CORE, Crossref, DOAJ, Internet Archive — graduate work often missed by mainstream search"
  },
  niche_theory: {
    sourceIds: ["semanticscholar", "crossref", "arxiv"],
    querySuffix: "niche theory underexplored marginal paradigm",
    label: "Niche theories",
    description: "Marginal paradigms and underexplored theoretical frameworks"
  },
  forgotten: {
    sourceIds: ["internet-archive", "doaj", "core", "nasa-ntrs"],
    querySuffix: "forgotten overlooked historical abandoned research",
    label: "Forgotten research",
    description: "Archived and long-tail scholarly material from deep indexes"
  },
  general_obscure: {
    sourceIds: ["semanticscholar", "arxiv", "crossref", "core", "doaj"],
    querySuffix: "obscure undercited overlooked",
    label: "General obscure",
    description: "Broad obscure-academic sweep across major open indexes"
  }
};

const NICHE_SIGNALS = [
  "obscure", "underexplored", "preprint", "dissertation", "thesis", "forgotten",
  "niche", "unreviewed", "working paper", "undercited", "marginal", "abandoned",
  "historical", "overlooked", "unpublished"
];

export function listObscureAcademicTiers() {
  return (Object.entries(TIER_CONFIG) as Array<[ObscureAcademicTier, TierConfig]>).map(([id, config]) => ({
    id,
    label: config.label,
    description: config.description,
    sourceIds: config.sourceIds
  }));
}

function computeObscureScore(
  result: { title: string; description: string; providerScore: number; redundancyCount?: number; sourceId: string },
  tier: ObscureAcademicTier
): number {
  const text = `${result.title} ${result.description}`.toLowerCase();
  let score = 40;

  for (const signal of NICHE_SIGNALS) {
    if (text.includes(signal)) score += 7;
  }

  if ((result.redundancyCount ?? 1) === 1) score += 8;
  if (result.providerScore < 75) score += 5;
  if (tier === "preprint" && (text.includes("arxiv") || result.sourceId === "arxiv")) score += 12;
  if (tier === "dissertation" && (text.includes("dissertation") || text.includes("thesis"))) score += 15;
  if (tier === "forgotten" && result.sourceId === "internet-archive") score += 10;

  return Math.min(100, Math.round(score));
}

export function computeObscureScoreForTest(
  result: { title: string; description: string; providerScore: number; redundancyCount?: number; sourceId: string },
  tier: ObscureAcademicTier
) {
  return computeObscureScore(result, tier);
}

export async function discoverObscureAcademic(
  query: string,
  limit: number,
  tier: ObscureAcademicTier = "general_obscure"
) {
  const config = TIER_CONFIG[tier];
  const augmentedQuery = `${query} ${config.querySuffix}`.trim();
  const report = await discoverAcademicIndexReport(augmentedQuery, Math.min(limit * 3, 36), {
    sourceIds: config.sourceIds
  });

  const results = report.results
    .map((result) => ({
      ...result,
      obscureScore: computeObscureScore(result, tier),
      obscureTier: tier,
      obscureSignals: NICHE_SIGNALS.filter((signal) =>
        `${result.title} ${result.description}`.toLowerCase().includes(signal)
      ).slice(0, 4)
    }))
    .sort((left, right) => right.obscureScore - left.obscureScore)
    .slice(0, limit);

  return {
    tier,
    tierLabel: config.label,
    query: augmentedQuery,
    results,
    diagnostics: report.diagnostics
  };
}
