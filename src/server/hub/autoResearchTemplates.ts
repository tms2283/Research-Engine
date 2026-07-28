import type { AutoResearchOutlineNode } from "../../shared/types";

export type TopicDomain = "product_consumer" | "policy_science" | "technology" | "general_academic";

const PRODUCT_SIGNALS =
  /\b(oreos?|flavor|flavour|product|packaging|snack|brand|consumer|sku|msrp|retail|cookie|beverage|cereal|cosmetic|apparel|merchandise|launch date|limited edition|market research)\b/i;
const POLICY_SIGNALS =
  /\b(policy|policies|regulation|regulatory|climate|energy|renewable|governance|legislation|meta-analysis|systematic review|public health|economics|geopolit|law|environment|carbon|emissions|sustainability|literature review|thesis|dissertation|epidemiology|healthcare|education reform|urban planning)\b/i;
const TECH_SIGNALS =
  /\b(software|api|code|programming|security|cyber|algorithm|machine learning|database|infrastructure|protocol|technical spec|devops|cloud|network|encryption|vulnerability)\b/i;

export function classifyTopicDomain(topic: string): TopicDomain {
  const lower = topic.toLowerCase();
  const score = (pattern: RegExp) => (lower.match(pattern) ?? []).length;
  const productScore = score(PRODUCT_SIGNALS);
  const policyScore = score(POLICY_SIGNALS);
  const techScore = score(TECH_SIGNALS);

  if (productScore > policyScore && productScore > techScore && productScore > 0) return "product_consumer";
  if (policyScore >= techScore && policyScore > 0) return "policy_science";
  if (techScore > 0) return "technology";
  return "general_academic";
}

function depthForPreset(preset: "quick" | "medium" | "full", tier: "core" | "secondary" | "deep") {
  const base = preset === "quick" ? 1 : preset === "medium" ? 2 : 4;
  if (tier === "core") return base;
  if (tier === "secondary") return Math.max(1, base - 1);
  return preset === "full" ? base + 1 : base;
}

function productConsumerOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  const depth = depthForPreset(preset, "core");
  const marketDepth = preset === "full" ? 4 : 2;
  const mediaDepth = preset === "quick" ? 1 : 3;
  return [
    { id: "core_scope", label: `${topic} — product definition`, category: "core", rationale: "Define exactly what this product refers to and its boundaries.", suggestedDepth: depth },
    { id: "core_background", label: `${topic} — market context`, category: "context", rationale: "Category, parent brand, and competitive landscape.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_composition", label: `${topic} — ingredients and specs`, category: "subtopic", rationale: "Technical composition and key attributes.", suggestedDepth: depth },
    { id: "subtopic_timeline", label: `${topic} — release and timeline`, category: "subtopic", rationale: "Origin, launch, and changes over time.", suggestedDepth: depth },
    { id: "market_price", label: `${topic} — pricing and availability`, category: "market", rationale: "Where sold, MSRP/current price, region/channel differences.", suggestedDepth: marketDepth },
    { id: "market_sales", label: `${topic} — sales and production`, category: "market", rationale: "Demand/performance signals and production references.", suggestedDepth: marketDepth },
    { id: "evidence_reviews", label: `${topic} — reviews and sentiment`, category: "evidence", rationale: "Qualitative and quantitative user response.", suggestedDepth: depth },
    { id: "media_images", label: `${topic} — packaging and visuals`, category: "media", rationale: "External visual evidence from source web pages.", suggestedDepth: mediaDepth },
    { id: "media_videos", label: `${topic} — video and ads`, category: "media", rationale: "Official/third-party video references and ad content.", suggestedDepth: mediaDepth },
    { id: "subtopic_related", label: `${topic} — variants and comparisons`, category: "subtopic", rationale: "Closest alternatives and comparative dimensions.", suggestedDepth: depthForPreset(preset, "secondary") }
  ];
}

function policyScienceOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  const depth = depthForPreset(preset, "core");
  return [
    { id: "core_scope", label: `${topic} — scope and definitions`, category: "core", rationale: "Key terms, boundaries, and what counts as in-scope.", suggestedDepth: depth },
    { id: "core_background", label: `${topic} — historical context`, category: "context", rationale: "How the issue evolved and prior policy cycles.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_stakeholders", label: `${topic} — stakeholders and actors`, category: "subtopic", rationale: "Governments, industry, civil society, and affected groups.", suggestedDepth: depth },
    { id: "subtopic_frameworks", label: `${topic} — policy frameworks and instruments`, category: "subtopic", rationale: "Regulations, incentives, standards, and enforcement tools.", suggestedDepth: depth },
    { id: "evidence_research", label: `${topic} — research evidence base`, category: "evidence", rationale: "Peer-reviewed studies, meta-analyses, and systematic reviews.", suggestedDepth: depthForPreset(preset, "deep") },
    { id: "evidence_data", label: `${topic} — data and metrics`, category: "evidence", rationale: "Quantitative indicators, datasets, and measurement approaches.", suggestedDepth: depth },
    { id: "subtopic_implementation", label: `${topic} — implementation and outcomes`, category: "subtopic", rationale: "Real-world rollout, compliance, and measured effects.", suggestedDepth: depth },
    { id: "subtopic_debate", label: `${topic} — debates and trade-offs`, category: "subtopic", rationale: "Competing claims, uncertainties, and open questions.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_comparisons", label: `${topic} — international comparisons`, category: "subtopic", rationale: "Cross-jurisdiction approaches and lessons learned.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_future", label: `${topic} — future outlook`, category: "subtopic", rationale: "Emerging trends, forecasts, and research gaps.", suggestedDepth: depthForPreset(preset, "secondary") }
  ];
}

function technologyOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  const depth = depthForPreset(preset, "core");
  return [
    { id: "core_scope", label: `${topic} — system overview`, category: "core", rationale: "Architecture, components, and problem domain.", suggestedDepth: depth },
    { id: "core_background", label: `${topic} — background and prior art`, category: "context", rationale: "Related systems, standards, and evolution.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_specs", label: `${topic} — specifications and APIs`, category: "subtopic", rationale: "Interfaces, protocols, and technical requirements.", suggestedDepth: depth },
    { id: "subtopic_security", label: `${topic} — security and reliability`, category: "subtopic", rationale: "Threat models, failure modes, and mitigations.", suggestedDepth: depth },
    { id: "evidence_benchmarks", label: `${topic} — benchmarks and evaluations`, category: "evidence", rationale: "Performance data, test results, and comparisons.", suggestedDepth: depthForPreset(preset, "deep") },
    { id: "subtopic_adoption", label: `${topic} — adoption and ecosystem`, category: "subtopic", rationale: "Deployments, integrations, and community usage.", suggestedDepth: depth },
    { id: "subtopic_alternatives", label: `${topic} — alternatives and trade-offs`, category: "subtopic", rationale: "Competing approaches and design choices.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_roadmap", label: `${topic} — roadmap and open issues`, category: "subtopic", rationale: "Known gaps, RFCs, and future direction.", suggestedDepth: depthForPreset(preset, "secondary") }
  ];
}

function generalAcademicOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  const depth = depthForPreset(preset, "core");
  return [
    { id: "core_scope", label: `${topic} — core concepts`, category: "core", rationale: "Definitions, scope, and central questions.", suggestedDepth: depth },
    { id: "core_background", label: `${topic} — background literature`, category: "context", rationale: "Foundational work and intellectual lineage.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_methods", label: `${topic} — methods and approaches`, category: "subtopic", rationale: "Study designs, methodologies, and data sources.", suggestedDepth: depth },
    { id: "evidence_findings", label: `${topic} — key findings`, category: "evidence", rationale: "Primary results, effect sizes, and consensus claims.", suggestedDepth: depthForPreset(preset, "deep") },
    { id: "subtopic_debate", label: `${topic} — controversies and gaps`, category: "subtopic", rationale: "Unresolved questions and conflicting evidence.", suggestedDepth: depth },
    { id: "subtopic_applications", label: `${topic} — applications and implications`, category: "subtopic", rationale: "Practical uses and downstream consequences.", suggestedDepth: depthForPreset(preset, "secondary") },
    { id: "subtopic_related", label: `${topic} — related topics`, category: "subtopic", rationale: "Adjacent fields and comparative lenses.", suggestedDepth: depthForPreset(preset, "secondary") }
  ];
}

export function buildDomainOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  switch (classifyTopicDomain(topic)) {
    case "product_consumer":
      return productConsumerOutline(topic, preset);
    case "policy_science":
      return policyScienceOutline(topic, preset);
    case "technology":
      return technologyOutline(topic, preset);
    default:
      return generalAcademicOutline(topic, preset);
  }
}

export function buildSemanticBranchNodes(
  topic: string,
  preset: "quick" | "medium" | "full",
  tokens: string[]
): AutoResearchOutlineNode[] {
  const domain = classifyTopicDomain(topic);
  const depth = preset === "quick" ? 1 : 2;
  const topicWords = new Set(topic.toLowerCase().split(/[^a-z0-9]+/g).filter((w) => w.length > 2));
  const uniqueTokens = tokens.filter((token, index) => tokens.indexOf(token) === index && !topicWords.has(token));

  const branchLabel = (token: string) => {
    switch (domain) {
      case "policy_science":
        return `${topic} — ${token} policy angle`;
      case "technology":
        return `${topic} — ${token} technical lens`;
      case "product_consumer":
        return `${topic} — ${token} market angle`;
      default:
        return `${topic} — ${token} research branch`;
    }
  };

  return uniqueTokens.slice(0, 4).map((token, idx) => ({
    id: `semantic_${idx + 1}`,
    label: branchLabel(token),
    category: "subtopic",
    rationale: `Expand coverage via the "${token}" concept within this topic.`,
    suggestedDepth: depth
  }));
}
