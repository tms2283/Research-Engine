import { z } from "zod";

function coerceQueryBoolean(value: unknown, defaultValue = true) {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  }
  return Boolean(value);
}

export const depthModeSchema = z.enum([
  "child",
  "student",
  "practitioner",
  "expert",
  "socratic",
  "analogy",
  "executive"
]);

export const autonomyLevelSchema = z.enum([
  "assistive",
  "guided",
  "autonomous",
  "full"
]);

export const sourceKindSchema = z.enum([
  "pdf",
  "web",
  "text",
  "markdown",
  "docx",
  "epub",
  "transcript",
  "audio",
  "image",
  "note",
  "csv",
  "xlsx"
]);

export const trustLabelSchema = z.enum([
  "primary_source",
  "user_note",
  "derived_summary",
  "web_secondary",
  "model_inference",
  "unverified_claim"
]);

export const artifactTypeSchema = z.enum([
  "deep-research-report",
  "summary",
  "briefing",
  "faq",
  "report",
  "study-guide",
  "timeline",
  "comparison",
  "glossary",
  "mind-map",
  "claim-evidence-tree",
  "flashcards",
  "quiz",
  "audio-overview",
  "audio-script",
  "canvas"
]);

export const egressModeSchema = z.enum([
  "local_only",
  "allow_configured_providers"
]);

export const egressControlSchema = z.object({
  approved: z.boolean().default(false),
  redaction: z.enum(["none", "mask_sensitive"]).default("mask_sensitive")
});

export const createProjectSchema = z.object({
  name: z.string().min(2).max(180),
  description: z.string().max(2000).optional().nullable(),
  defaultDepth: depthModeSchema.default("student"),
  autonomyLevel: autonomyLevelSchema.default("guided"),
  egressMode: egressModeSchema.default("local_only")
});

export const updateProjectSchema = z.object({
  name: z.string().min(2).max(180).optional(),
  description: z.string().max(2000).nullable().optional(),
  defaultDepth: depthModeSchema.optional(),
  autonomyLevel: autonomyLevelSchema.optional(),
  egressMode: egressModeSchema.optional(),
  archived: z.boolean().optional()
}).refine((value) => Object.keys(value).length > 0, {
  message: "At least one project field is required"
});

export const importProjectBundleSchema = z.object({
  bundleVersion: z.number().int().positive(),
  schemaVersion: z.number().int().positive(),
  project: z.object({
    name: z.string().min(2).max(180),
    description: z.string().max(2000).nullable().optional(),
    defaultDepth: depthModeSchema.default("student"),
    autonomyLevel: autonomyLevelSchema.default("guided")
  }).passthrough(),
  sources: z.array(z.record(z.string(), z.unknown())).default([]),
  documents: z.array(z.record(z.string(), z.unknown())).default([]),
  passages: z.array(z.record(z.string(), z.unknown())).default([]),
  selections: z.array(z.record(z.string(), z.unknown())).default([]),
  artifacts: z.array(z.record(z.string(), z.unknown())).default([]),
  artifactVersions: z.array(z.record(z.string(), z.unknown())).default([]),
  claims: z.array(z.record(z.string(), z.unknown())).default([]),
  citations: z.array(z.record(z.string(), z.unknown())).default([]),
  notes: z.array(z.record(z.string(), z.unknown())).default([]),
  markups: z.array(z.record(z.string(), z.unknown())).default([]),
  tasks: z.array(z.record(z.string(), z.unknown())).default([]),
  agentRuns: z.array(z.record(z.string(), z.unknown())).default([]),
  pluginInstalls: z.array(z.record(z.string(), z.unknown())).default([]),
  graph: z.object({
    nodes: z.array(z.record(z.string(), z.unknown())).default([]),
    edges: z.array(z.record(z.string(), z.unknown())).default([])
  }).default({ nodes: [], edges: [] })
}).passthrough();

export const discoverSourcesSchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(2).max(500),
  sourceMode: z.enum(["all", "academic", "web"]).default("all"),
  maxResults: z.number().int().min(1).max(25).default(8),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  perProviderLimit: z.number().int().min(1).max(50).optional(),
  egress: egressControlSchema.optional()
});

export const ingestSourceSchema = z.object({
  projectId: z.string().min(1),
  kind: sourceKindSchema,
  title: z.string().max(300).optional(),
  uri: z.string().url().optional().nullable(),
  content: z.string().optional(),
  trustLabel: trustLabelSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
}).refine((value) => value.uri || value.content, {
  message: "Either uri or content is required"
});

export const refreshSourceSchema = z.object({
  sourceId: z.string().min(1),
  options: z.record(z.string(), z.unknown()).optional()
});

export const updateSourceSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  uri: z.string().url().nullable().optional(),
  trustLabel: trustLabelSchema.optional(),
  summary: z.string().max(4000).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
}).refine((value) => Object.keys(value).length > 0, {
  message: "At least one source field is required"
});

export const createSelectionSchema = z.object({
  projectId: z.string().min(1),
  documentId: z.string().min(1),
  passageId: z.string().optional().nullable(),
  selectedText: z.string().min(1).max(12000),
  contextBefore: z.string().max(5000).default(""),
  contextAfter: z.string().max(5000).default(""),
  charStart: z.number().int().nonnegative().nullable().optional(),
  charEnd: z.number().int().nonnegative().nullable().optional(),
  pageNumber: z.number().int().positive().nullable().optional(),
  anchorJson: z.record(z.string(), z.unknown()).optional()
});

export const explainSelectionSchema = z.object({
  projectId: z.string().min(1),
  selectionId: z.string().optional(),
  text: z.string().min(1).max(12000).optional(),
  depthMode: depthModeSchema,
  goal: z.string().max(500).optional(),
  egress: egressControlSchema.optional()
}).refine((value) => value.selectionId || value.text, {
  message: "selectionId or text is required"
});

export const hybridSearchSchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(1).max(500),
  limit: z.number().int().min(1).max(50).default(10),
  sourceIds: z.array(z.string().min(1)).optional(),
  trustFilter: z.array(z.string()).optional(),
  /** Audit/adversarial searches may opt in; retracted/excluded sources are omitted by default. */
  includeExcludedSources: z.boolean().default(false)
});

export const generateArtifactSchema = z.object({
  projectId: z.string().min(1),
  type: artifactTypeSchema,
  selectionId: z.string().optional(),
  sourceIds: z.array(z.string()).optional(),
  title: z.string().max(300).optional(),
  instructions: z.string().max(4000).optional(),
  templateId: z.string().max(120).optional(),
  egress: egressControlSchema.optional()
});

export const listArtifactVersionsSchema = z.object({
  artifactId: z.string().min(1)
});

export const chatSourcesSchema = z.object({
  projectId: z.string().min(1),
  question: z.string().min(2).max(2000),
  sourceIds: z.array(z.string()).optional(),
  includeExcludedSources: z.boolean().default(false),
  egress: egressControlSchema.optional(),
  chatStyle: z.string().optional(),
  responseLength: z.string().optional(),
  customInstruction: z.string().optional(),
  depthMode: depthModeSchema.optional()
});

export const conciergeRequestSchema = z.object({
  projectId: z.string().min(1),
  input: z.string().min(2).max(4000),
  intentOverride: z.enum(["explain", "research", "compare", "navigate"]).optional(),
  frameworkId: z.string().min(1).max(80).optional(),
  depthMode: depthModeSchema.optional(),
  /** When set, Concierge logs the turn onto this Research Line and may pin related passages. */
  researchLineId: z.string().min(1).optional(),
  /** Work on a Claim — resolves Research Line from the EO when researchLineId omitted. */
  epistemicObjectId: z.string().min(1).optional(),
  pinRelated: z.boolean().optional(),
  egress: egressControlSchema.optional()
});

export const insightSynthesisSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(4).max(4000),
  mode: z.enum(["standard", "serendipity", "breakthrough"]).default("breakthrough"),
  frameworkIds: z.array(z.string().min(1).max(80)).max(6).optional(),
  depthMode: depthModeSchema.optional(),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  crossProjectIds: z.array(z.string().min(1).max(120)).max(3).optional(),
  maxPassages: z.number().int().min(4).max(30).optional(),
  egress: egressControlSchema.optional()
});

/** Thinking Methods Substrate — Breakthrough Mode (topology + creative pack + adversarial). */
export const breakthroughModeSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(4).max(4000),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  crossProjectIds: z.array(z.string().min(1).max(120)).max(3).optional(),
  maxPassages: z.number().int().min(4).max(30).optional(),
  materializeGraph: z.boolean().optional(),
  /** Optional Research Line to bind the minted Epistemic Object (Claim). */
  researchLineId: z.string().min(1).optional(),
  egress: egressControlSchema.optional()
});

export const listThinkingMethodsSchema = z.object({
  kind: z.enum(["prompt", "topology", "protocol", "native"]).optional(),
  category: z.string().min(1).max(40).optional()
});

export const questionShapeSchema = z.enum([
  "support_check",
  "coverage_gap",
  "breakthrough",
  "neglected_view",
  "causation",
  "literature"
]);

/** One question, several methods, each with its own artifact. Depth is presentation only. */
export const thinkingPanelSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(4).max(4000),
  shape: questionShapeSchema.optional(),
  methodIds: z.array(z.string().min(1).max(80)).max(6).optional(),
  depthMode: depthModeSchema.optional(),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  maxPassages: z.number().int().min(4).max(30).optional(),
  egress: egressControlSchema.optional()
});

/** Thesis, then antithesis, then synthesis. Three passes on the same prompt. */
export const dialecticProtocolSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(4).max(4000),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  maxPassages: z.number().int().min(4).max(30).optional(),
  egress: egressControlSchema.optional()
});

export const obscureAcademicDiscoverySchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(2).max(500),
  tier: z.enum(["preprint", "dissertation", "niche_theory", "forgotten", "general_obscure"]).default("general_obscure"),
  limit: z.number().int().min(3).max(24).default(12),
  egress: egressControlSchema.optional()
});

export const exportInsightArtifactSchema = z.object({
  insightId: z.string().min(1)
});

export const graphQuerySchema = z.object({
  viewMode: z.enum([
    "full_network",
    "provenance_chain",
    "claims_evidence",
    "concept_map",
    "contradictions",
    "timeline",
    "source_clusters",
    "argument_map",
    "sankey_provenance",
    "adversarial",
    "constellation"
  ]).default("full_network"),
  kinds: z.preprocess((value) => {
    if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
    return value;
  }, z.array(z.string().min(1).max(40)).optional()),
  minConfidence: z.coerce.number().min(0).max(1).optional(),
  search: z.string().max(200).optional(),
  refId: z.string().min(1).max(120).optional(),
  centerNodeId: z.string().min(1).max(120).optional(),
  depth: z.coerce.number().int().min(1).max(4).optional(),
  // .default(true): under Zod 4 a missing key never reaches preprocess, so without it every plain GET /graph was a 400.
  sync: z.preprocess((value) => coerceQueryBoolean(value, true), z.boolean()).default(true),
  limit: z.coerce.number().int().min(10).max(500).default(200),
  asOf: z.string().min(10).max(40).optional(),
  constellationProjectIds: z.preprocess((value) => {
    if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
    return value;
  }, z.array(z.string().min(1)).optional())
});

export const createHypothesisSchema = z.object({
  projectId: z.string().min(1),
  statement: z.string().min(3).max(2000),
  falsificationTest: z.string().max(2000).optional(),
  supportingNodeIds: z.array(z.string()).optional(),
  contraryNodeIds: z.array(z.string()).optional(),
  novelty: z.enum(["incremental", "surprising", "breakthrough"]).optional()
});

export const whatIfEdgeSchema = z.object({
  projectId: z.string().min(1),
  sourceNodeId: z.string().min(1),
  targetNodeId: z.string().min(1),
  kind: z.string().min(1).max(40).default("related"),
  hypothesis: z.string().max(500).optional()
});

export const createGraphEdgeSchema = z.object({
  projectId: z.string().min(1),
  sourceNodeId: z.string().min(1),
  targetNodeId: z.string().min(1),
  kind: z.string().min(1).max(40),
  weight: z.number().min(0).max(1).optional(),
  evidence: z.record(z.string(), z.unknown()).optional()
});

export const updateGraphNodeSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  confidence: z.number().min(0).max(1).optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

export const createAudioOverviewSchema = z.object({
  projectId: z.string().min(1),
  sourceIds: z.array(z.string()).optional(),
  title: z.string().max(300).optional(),
  tone: z.string().max(120).default("conversational"),
  minutes: z.number().int().min(2).max(20).default(6),
  generateAudio: z.boolean().default(false),
  egress: egressControlSchema.optional()
});

export const createMarkupSchema = z.object({
  projectId: z.string().min(1),
  targetKind: z.string().min(1).max(80),
  targetId: z.string().max(200).nullable().optional(),
  markupType: z.enum(["note", "highlight", "markup"]).default("note"),
  selectedText: z.string().max(12000).nullable().optional(),
  body: z.string().max(8000).default(""),
  color: z.string().max(40).default("gold"),
  anchorJson: z.record(z.string(), z.unknown()).optional()
});

export const createTaskSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(2).max(300),
  sourceRefJson: z.record(z.string(), z.unknown()).default({})
});

export const createNoteSchema = z.object({
  projectId: z.string().min(1),
  selectionId: z.string().nullable().optional(),
  title: z.string().min(1).max(300),
  content: z.string().optional(),
  body: z.string().optional(),
  format: z.string().default("markdown"),
  metadataJson: z.record(z.string(), z.unknown()).optional()
});

export const updateTaskSchema = z.object({
  status: z.enum(["open", "done", "blocked"])
});

export const updateClaimSchema = z.object({
  supportStatus: z.enum(["supported", "weak", "unsupported", "conflicting", "needs_verification"])
});

export const createClaimFromSelectionSchema = z.object({
  claimText: z.string().min(3).max(4000).optional(),
  supportStatus: z.enum(["supported", "weak", "unsupported", "conflicting", "needs_verification"]).default("needs_verification")
});

export const addQualitySourceSchema = z.object({
  name: z.string().min(2).max(180),
  url: z.string().min(3).max(600),
  category: z.string().min(2).max(120).default("General"),
  accessType: z.enum(["public_api", "crawlable_site", "repository", "reference"]).default("reference"),
  notes: z.string().max(1000).default(""),
  noManualSetupConfirmed: z.literal(true)
});

export const importFlashcardsSchema = z.object({
  artifactId: z.string().min(1).optional(),
  cards: z.array(z.object({
    front: z.string().min(1).max(4000),
    back: z.string().min(1).max(8000)
  })).max(120).optional()
}).refine((input) => Boolean(input.artifactId) || (input.cards?.length ?? 0) > 0, {
  message: "Provide artifactId or at least one card"
});

export const reviewFlashcardSchema = z.object({
  rating: z.enum(["again", "hard", "good", "easy"])
});

export const createAgentRunSchema = z.object({
  projectId: z.string().min(1),
  goal: z.string().min(2).max(2000),
  autonomyLevel: autonomyLevelSchema,
  budgetJson: z.record(z.string(), z.unknown()).default({
    maxSteps: 6,
    maxProviderCalls: 8,
    requireApprovalForExternalSearch: true
  })
});

export const updateAgentRunSchema = z.object({
  status: z.enum(["running", "paused", "stopped"])
});

export const autoResearchPresetSchema = z.enum(["quick", "medium", "full"]);

export const generateAutoResearchOutlineSchema = z.object({
  projectId: z.string().min(1),
  topic: z.string().min(2).max(300),
  preset: autoResearchPresetSchema.default("medium"),
  smartMode: z.boolean().default(true)
});

export const startAutoResearchRunSchema = z.object({
  projectId: z.string().min(1),
  topic: z.string().min(2).max(300),
  preset: autoResearchPresetSchema.default("medium"),
  smartMode: z.boolean().default(true),
  autonomyLevel: autonomyLevelSchema.default("autonomous"),
  includeNodeIds: z.array(z.string().min(1)).default([]),
  excludeNodeIds: z.array(z.string().min(1)).default([]),
  customNodes: z.array(z.string().min(1).max(120)).max(30).default([]),
  nodeOrder: z.array(z.string().min(1)).optional(),
  nodeNotes: z.record(z.string().min(1), z.string().max(500)).optional(),
  advanced: z.object({
    depth: z.number().int().min(1).max(5).default(2),
    breadth: z.number().int().min(1).max(12).default(4),
    includeMedia: z.boolean().default(true),
    mediaTypes: z.array(z.enum(["images", "videos", "audio", "documents", "infographics"])).default(["images", "videos", "documents"]),
    sourceMode: z.enum(["mixed", "internal_only", "external_only"]).default("mixed"),
    specificSites: z.array(z.string().min(2).max(200)).max(50).default([]),
    informativeStyle: z.enum(["informative", "explanatory", "analytical"]).default("informative"),
    coverageThreshold: z.number().min(0).max(1).default(0.7)
  }).default({
    depth: 2,
    breadth: 4,
    includeMedia: true,
    mediaTypes: ["images", "videos", "documents"],
    sourceMode: "mixed",
    specificSites: [],
    informativeStyle: "informative",
    coverageThreshold: 0.7
  })
});

export const upsertProviderSettingSchema = z.object({
  providerId: z.string().min(1),
  capabilityId: z.string().min(1),
  enabled: z.boolean(),
  settings: z.record(z.string(), z.unknown()).optional()
});

export const providerTestSchema = z.object({
  provider: z.string().min(1)
});

export const retrievalConfigSchema = z.object({
  maxPassages: z.number().int().min(1).max(100).default(12),
  lexicalWeight: z.number().min(0).max(1).default(0.4),
  vectorWeight: z.number().min(0).max(1).default(0.6),
  recencyWeight: z.number().min(0).max(1).default(0),
  qualityWeight: z.number().min(0).max(1).default(0),
  minScore: z.number().min(0).max(1).default(0),
  sourceScope: z.object({
    sourceIds: z.array(z.string().min(1)).optional()
  }).default({}),
  requireCitations: z.boolean().default(true),
  embeddingModel: z.string().nullable().default("simple-v1"),
  embeddingProvider: z.string().nullable().default("local")
});

export const updateRetrievalConfigSchema = retrievalConfigSchema.partial();

export const importQualitySourceRegistrySchema = z.object({
  version: z.number().int().positive(),
  sources: z.array(z.object({
    id: z.string().optional(),
    name: z.string().min(2),
    url: z.string().url(),
    category: z.string().default("General"),
    accessType: z.string(),
    notes: z.string().optional()
  })),
  apply: z.boolean().default(false)
});

export const locateModeSchema = z.enum([
  "general",
  "omni_locator",
  "provider_specific",
  "academic",
  "code",
  "public_records",
  "vulnerability",
  "packages",
  "blockchain",
  "images",
  "archives",
  "infrastructure",
  "web",
  "all",
  "security_research"
]);

export const locateIntentSchema = z.enum([
  "general",
  "asset_discovery",
  "documentation_lookup",
  "download_locator",
  "code_reference",
  "package_reference",
  "vulnerability_research",
  "security_research"
]);

export const locatorProviderClassSchema = z.enum([
  "web_search",
  "academic_catalog",
  "academic_metadata",
  "code_repository_index",
  "package_catalog",
  "known_issue_catalog",
  "archive_shadow",
  "certificate_catalog",
  "public_host_metadata",
  "url_observation_index",
  "knowledge_graph",
  "exposure_metadata",
  "reputation_metadata",
  "public_snippet_index",
  "watchlist_delta",
  "blockchain_explorer",
  "image_index",
  "archive_catalog",
  "low_visibility_index",
  "infrastructure_history",
  "local_index",
  "public_records",
  "manual_fallback"
]);

export const locateSourcesSchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(2).max(500),
  mode: locateModeSchema.default("omni_locator"),
  intent: locateIntentSchema.default("general"),
  sourceMode: z.enum(["all", "web", "academic"]).default("all"),
  maxResults: z.number().int().min(1).max(100).default(10),
  includeExternal: z.boolean().default(true),
  includeLocal: z.boolean().default(true),
  providerClasses: z.array(locatorProviderClassSchema).optional(),
  authorizedScope: z.any().optional(),
  privacy: z.any().optional(),
  egress: egressControlSchema.optional()
});

export const createLocatorWatchlistSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(2).max(180),
  query: z.string().min(2).max(500),
  mode: locateModeSchema.default("omni_locator"),
  intent: locateIntentSchema.default("general"),
  sourceMode: z.enum(["all", "web", "academic"]).default("all"),
  providerClasses: z.array(locatorProviderClassSchema).default([]),
  sourceIds: z.array(z.string()).default([]),
  authorizedScope: z.record(z.string(), z.unknown()).default({}),
  enabled: z.boolean().default(true),
  intervalMinutes: z.number().int().min(60).default(1440),
  /**
   * Opt-in standing approval for this watchlist's query to reach configured
   * external discovery providers on unattended (scheduled) runs. Only the
   * query text leaves the machine, and only when the project's egress mode is
   * allow_configured_providers. Default off: runs stay local.
   */
  standingEgressApproval: z.boolean().default(false),
  /** Ingest newly discovered results into the project and resync its graph. */
  autoIngest: z.boolean().default(false)
});

export const runLocatorWatchlistSchema = z.object({
  egress: egressControlSchema.optional()
});

export const updateLocatorWatchlistSchema = createLocatorWatchlistSchema.partial();

export const runDueLocatorWatchlistsSchema = z.object({
  projectId: z.string().optional(),
  force: z.boolean().optional(),
  limit: z.number().optional()
});

export const installPluginSchema = z.object({
  name: z.string().min(2),
  version: z.string().min(1),
  permissions: z.array(z.string()).default([]),
  capabilities: z.array(z.string()).default([])
});

export const pluginManifestSchema = z.object({
  name: z.string().min(2).max(120),
  version: z.string().min(1).max(80),
  projectId: z.string().optional(),
  permissions: z.array(z.string()).default([]),
  capabilities: z.array(z.string()).default([])
});

export const agentBudgetSchema = z.object({
  maxEgressBytes: z.number().int().min(0).max(50_000_000).optional(),
  maxCloudCalls: z.number().int().min(0).max(500).optional(),
  maxCaptureJobs: z.number().int().min(0).max(100).optional(),
  autonomy: autonomyLevelSchema.optional()
});

export const createResearchLineSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(2).max(200),
  goal: z.string().max(2000).optional(),
  budget: agentBudgetSchema.optional()
});

export const updateResearchLineSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  goal: z.string().max(2000).optional(),
  status: z.enum(["active", "paused", "archived"]).optional(),
  budget: agentBudgetSchema.optional(),
  /** Optional cross-project references (Track A metadata only — no Brain coupling). */
  linkedProjectIds: z.array(z.string().min(1)).max(5).optional(),
  /** Bind or clear the canonical Epistemic Object (Claim) for this line. */
  epistemicObjectId: z.string().min(1).nullable().optional()
});

export const pinToResearchLineSchema = z.object({
  refKind: z.enum(["passage", "claim", "source", "artifact", "graph_node", "note"]),
  refId: z.string().min(1),
  excerpt: z.string().max(2000).optional(),
  citationLabel: z.string().max(300).optional(),
  rank: z.number().int().min(0).max(10_000).optional(),
  pinnedBy: z.enum(["user", "agent", "tool"]).optional(),
  clientOpId: z.string().min(4).max(120).optional()
});

export const roomAuthorSchema = z.string().trim().toLowerCase().min(1).max(40).regex(/^[a-z0-9][a-z0-9-]*$/);
export const roomRelationSchema = z.enum(["fault", "confirmation", "reproduce", "supersedes", "reply"]);

export const postRoomTurnSchema = z.object({
  projectId: z.string().min(1),
  lineId: z.string().min(1).optional(),
  author: roomAuthorSchema,
  question: z.string().trim().min(1).max(2000),
  method: z.string().trim().min(1).max(80),
  claim: z.string().trim().min(1).max(2000),
  body: z.string().max(100_000).optional(),
  relation: roomRelationSchema.optional(),
  targetTurnId: z.string().min(1).optional(),
  clientOpId: z.string().min(4).max(120).optional()
}).refine((value) => (value.relation == null) === (value.targetTurnId == null), {
  message: "relation and targetTurnId are set together"
});

export const roomVoteSchema = z.object({
  projectId: z.string().min(1),
  turnId: z.string().min(1),
  author: roomAuthorSchema,
  value: z.union([z.literal(1), z.literal(-1)])
});

export const listRoomTurnsSchema = z.object({
  projectId: z.string().min(1),
  lineId: z.string().min(1).optional(),
  unansweredFor: roomAuthorSchema.optional()
});

export const subscriptionVoiceSchema = z.enum(["grok", "claude", "cursor"]);

/** A person approves one subscription-CLI question. approved must be the literal true from that click. */
export const askSubscriptionSchema = z.object({
  projectId: z.string().min(1),
  lineId: z.string().min(1),
  author: roomAuthorSchema.default("tim"),
  voice: subscriptionVoiceSchema,
  question: z.string().trim().min(1).max(4000),
  approved: z.literal(true),
  clientOpId: z.string().min(4).max(120).optional()
});

export const researchLineNodeSchema = z.object({
  kind: z.enum(["goal", "question", "finding", "todo", "decision", "gap", "outline_item", "message"]),
  content: z.string().min(1).max(4000),
  status: z.enum(["pending", "active", "resolved", "rejected", "open", "done"]).optional(),
  parentId: z.string().min(1).optional(),
  rank: z.number().int().min(0).max(10_000).optional(),
  source: z.enum(["user", "agent", "tool", "system"]).optional(),
  weight: z.number().min(0).max(10).optional(),
  links: z.array(z.object({ to: z.string(), relation: z.string() })).max(20).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  clientOpId: z.string().min(4).max(120).optional()
});

export const verifyDraftSchema = z.object({
  projectId: z.string().min(1),
  draft: z.string().min(8).max(50_000),
  query: z.string().min(2).max(500).optional(),
  sourceIds: z.array(z.string().min(1)).max(25).optional(),
  /** Optional Claim/EO target — recorded on the verify result for agent provenance. */
  epistemicObjectId: z.string().min(1).optional(),
  clientOpId: z.string().min(4).max(120).optional(),
  budget: agentBudgetSchema.optional(),
  egress: egressControlSchema.optional()
});

export const epistemicRungSchema = z.enum(["V0", "V1", "V2", "V3", "V4"]);
export const epistemicStatusSchema = z.enum(["speculative", "testable", "surviving", "refuted"]);
const epistemicClaimVersionSchema = z.object({
  claimId: z.string().min(1).max(200),
  versionId: z.string().min(1).max(200)
});

const scientificPassageRefsSchema = z.object({
  projectId: z.string().min(1),
  passageIds: z.array(z.string().min(1)).max(500).default([])
});

const reviewStudyDesignSchema = z.enum([
  "randomized_controlled_trial",
  "cohort",
  "case_control",
  "cross_sectional",
  "qualitative",
  "case_report",
  "modeling",
  "systematic_review",
  "meta_analysis",
  "unknown"
]);

const studyRecordKindSchema = z.enum([
  "publication",
  "preprint",
  "protocol",
  "trial_registration",
  "dataset",
  "correction",
  "retraction",
  "follow_up",
  "conference_abstract"
]);

const studyIdentifiersSchema = z.object({
  doi: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  pmid: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  arxiv: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  registryAccession: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  datasetId: z.union([z.string(), z.array(z.string())]).nullable().optional()
});

const propositionalFormulaSchema: z.ZodType<unknown> = z.lazy(() => z.union([
  z.object({ type: z.literal("atom"), name: z.string().min(1).max(200) }).strict(),
  z.object({ type: z.literal("not"), operand: propositionalFormulaSchema }).strict(),
  z.object({
    type: z.enum(["and", "or", "implies", "iff"]),
    left: propositionalFormulaSchema,
    right: propositionalFormulaSchema
  }).strict()
]));

/** Native scientific-method executions. Every successful run is persisted as a MethodRun. */
export const runScientificMethodSchema = z.discriminatedUnion("method", [
  scientificPassageRefsSchema.extend({
    method: z.literal("systematic_review_screening"),
    input: z.object({
      records: z.array(z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        abstract: z.string().nullable().optional(),
        year: z.number().int().nullable().optional(),
        studyDesign: reviewStudyDesignSchema.nullable().optional(),
        peerReviewed: z.boolean().nullable().optional(),
        retracted: z.boolean().nullable().optional()
      })).min(1).max(10_000),
      criteria: z.object({
        requiredTerms: z.array(z.string().min(1)).max(100).optional(),
        excludedTerms: z.array(z.string().min(1)).max(100).optional(),
        minYear: z.number().int().optional(),
        maxYear: z.number().int().optional(),
        allowedStudyDesigns: z.array(reviewStudyDesignSchema).max(20).optional(),
        requirePeerReviewed: z.boolean().optional(),
        excludeRetracted: z.boolean().optional()
      })
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("risk_of_bias"),
    input: z.object({
      sourceId: z.string().min(1),
      design: z.enum(["randomized_controlled_trial", "cohort", "case_control"]),
      signallingAnswers: z.partialRecord(
        z.enum([
          "randomization_process",
          "deviations_from_intended_interventions",
          "missing_outcome_data",
          "measurement_of_outcome",
          "selection_of_reported_result",
          "confounding",
          "selection_of_participants",
          "classification_of_interventions_or_exposures",
          "missing_data",
          "measurement_of_outcomes"
        ]),
        z.enum(["yes", "probably_yes", "probably_no", "no", "no_information", "not_applicable"])
      )
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("evidence_certainty"),
    input: z.object({
      evidenceBody: z.object({
        id: z.string().min(1),
        studyDesign: reviewStudyDesignSchema,
        underlyingStudyDesign: reviewStudyDesignSchema.exclude(["systematic_review", "meta_analysis"]).optional(),
        description: z.string().min(1).max(20_000).optional()
      }),
      reviewerJudgments: z.object({
        downgrades: z.object({
          risk_of_bias: z.object({ judgment: z.enum(["not_serious", "serious", "very_serious", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          inconsistency: z.object({ judgment: z.enum(["not_serious", "serious", "very_serious", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          indirectness: z.object({ judgment: z.enum(["not_serious", "serious", "very_serious", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          imprecision: z.object({ judgment: z.enum(["not_serious", "serious", "very_serious", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          publication_bias: z.object({ judgment: z.enum(["not_serious", "serious", "very_serious", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) })
        }),
        upgrades: z.object({
          large_effect: z.object({ judgment: z.enum(["absent", "present", "not_applicable", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          dose_response: z.object({ judgment: z.enum(["absent", "present", "not_applicable", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) }),
          residual_confounding: z.object({ judgment: z.enum(["absent", "present", "not_applicable", "not_assessable"]), rationale: z.string(), evidenceLocators: z.array(z.string()) })
        })
      }),
      negativeResults: z.array(z.object({
        id: z.string(),
        outcome: z.enum(["no_effect", "harm", "null", "contradictory", "not_confirmed", "other"]),
        rationale: z.string(),
        evidenceLocators: z.array(z.string())
      })).max(1_000).optional()
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("meta_analysis"),
    input: z.object({
      estimates: z.array(z.object({
        id: z.string().min(1),
        effect: z.number().finite(),
        standardError: z.number().finite().positive()
      })).min(2).max(1_000),
      model: z.enum(["fixed", "random"]),
      confidenceLevel: z.number().finite().gt(0).lt(1).optional()
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("bayesian_update"),
    input: z.object({
      priorProbability: z.number().finite().gt(0).lt(1),
      evidence: z.array(z.object({
        id: z.string().min(1),
        likelihoodRatio: z.number().finite().positive()
      })).max(1_000)
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("causal_dag_analysis"),
    input: z.object({
      nodes: z.array(z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        observed: z.boolean(),
        temporalOrder: z.number().finite().optional()
      })).min(2).max(250),
      edges: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) })).max(5_000),
      exposureId: z.string().min(1),
      outcomeId: z.string().min(1)
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("causal_effect_estimation"),
    input: z.discriminatedUnion("method", [
      z.object({
        method: z.enum(["difference_in_means", "iptw"]),
        rows: z.array(z.record(z.string(), z.unknown())).min(4).max(5_000),
        treatmentKey: z.string().min(1),
        outcomeKey: z.string().min(1),
        covariateKeys: z.array(z.string().min(1)).max(20).optional(),
        declaredAssumptions: z.array(z.enum([
          "consistency", "no_interference", "no_unmeasured_confounding",
          "positivity", "correct_propensity_model", "parallel_trends"
        ])).max(6).optional(),
        options: z.object({
          positivityBound: z.number().finite().gte(0.001).lt(0.5).optional(),
          maxIterations: z.number().int().min(1).max(100).optional(),
          truncationUpperQuantiles: z.array(z.number().finite().gte(0.5).lt(1)).max(3).optional()
        }).optional()
      }),
      z.object({
        method: z.literal("difference_in_differences"),
        data: z.discriminatedUnion("kind", [
          z.object({
            kind: z.literal("rows"),
            rows: z.array(z.record(z.string(), z.unknown())).min(8).max(5_000),
            groupKey: z.string().min(1),
            timeKey: z.string().min(1),
            outcomeKey: z.string().min(1),
            treatedGroupValue: z.union([z.string(), z.number().finite(), z.boolean()]),
            postTimeValue: z.union([z.string(), z.number().finite(), z.boolean()])
          }),
          z.object({
            kind: z.literal("aggregates"),
            cells: z.array(z.object({
              group: z.enum(["treated", "control"]),
              time: z.enum(["pre", "post"]),
              meanOutcome: z.number().finite(),
              count: z.number().int().min(2),
              variance: z.number().finite().nonnegative().optional()
            })).length(4)
          })
        ]),
        declaredAssumptions: z.array(z.enum([
          "consistency", "no_interference", "no_unmeasured_confounding",
          "positivity", "correct_propensity_model", "parallel_trends"
        ])).max(6).optional()
      })
    ])
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("meta_sensitivity"),
    input: z.object({
      estimates: z.array(z.object({
        id: z.string().min(1),
        effect: z.number().finite(),
        standardError: z.number().finite().positive()
      })).min(2).max(1_000),
      confidenceLevel: z.number().finite().gt(0).lt(1).optional(),
      thresholds: z.object({
        pooledEffectShiftStandardErrors: z.number().finite().positive().optional(),
        tauSquaredRelativeChange: z.number().finite().nonnegative().optional(),
        eggerAlpha: z.number().finite().gt(0).lt(1).optional()
      }).optional(),
      cumulativeOrder: z.array(z.string().min(1)).max(1_000).optional()
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("study_identity_resolution"),
    input: z.object({
      records: z.array(z.object({
        id: z.string().min(1),
        kind: studyRecordKindSchema,
        title: z.string().nullable().optional(),
        authors: z.array(z.string()).nullable().optional(),
        year: z.number().int().nullable().optional(),
        sampleSize: z.number().int().nonnegative().nullable().optional(),
        intervention: z.string().nullable().optional(),
        identifiers: studyIdentifiersSchema.nullable().optional(),
        doi: z.string().nullable().optional(),
        pmid: z.string().nullable().optional(),
        arxiv: z.string().nullable().optional(),
        registryAccession: z.string().nullable().optional(),
        datasetId: z.string().nullable().optional(),
        relatedRecordIds: z.array(z.string()).nullable().optional(),
        relatedIdentifiers: studyIdentifiersSchema.nullable().optional(),
        retractsDoi: z.string().nullable().optional(),
        correctsDoi: z.string().nullable().optional(),
        updatesDoi: z.string().nullable().optional(),
        provenance: z.record(z.string(), z.unknown()).nullable().optional()
      })).min(1).max(5_000),
      options: z.object({ maxPairComparisons: z.number().int().positive().max(250_000).optional() }).optional()
    })
  }),
  scientificPassageRefsSchema.extend({
    method: z.literal("formal_argument_analysis"),
    input: z.discriminatedUnion("mode", [
      z.object({
        mode: z.literal("argument"),
        argument: z.object({
          premises: z.array(propositionalFormulaSchema).max(1_000),
          conclusion: propositionalFormulaSchema
        })
      }),
      z.object({
        mode: z.literal("argument_map"),
        map: z.object({
          claims: z.array(z.object({ id: z.string().min(1), label: z.string().optional() })).max(512),
          edges: z.array(z.object({
            fromId: z.string().min(1),
            toId: z.string().min(1),
            kind: z.enum(["support", "attack"])
          })).max(4_096)
        })
      })
    ])
  })
]);

export type RunScientificMethodInput = z.infer<typeof runScientificMethodSchema>;

/** Server-orchestrated verifier: caller selects only the Claim and locked evidence. */
export const runIndependentVerificationSchema = z.object({
  projectId: z.string().min(1),
  epistemicObjectId: z.string().min(1).max(300),
  passageIds: z.array(z.string().min(1).max(300)).min(1).max(500),
  egress: egressControlSchema.optional()
});

export type RunIndependentVerificationInput = z.infer<typeof runIndependentVerificationSchema>;

/** Captured outputs for the built-in finite-universe comparative research suite. */
export const evaluateComparativeResearchFixtureSchema = z.object({
  runs: z.array(z.object({
    systemId: z.string().min(1).max(300),
    caseId: z.string().min(1).max(300),
    runId: z.string().min(1).max(300),
    retrievedSourceIds: z.array(z.string().min(1)).max(50_000),
    attemptedSourceIds: z.array(z.string().min(1)).max(50_000),
    inaccessibleSourceIds: z.array(z.string().min(1)).max(50_000),
    failedSourceIds: z.array(z.string().min(1)).max(50_000),
    claimAssessments: z.array(z.object({
      claimId: z.string().min(1),
      verdict: z.enum(["supported", "contradicted", "uncertain"]),
      citedSourceIds: z.array(z.string().min(1)).max(50_000)
    })).max(10_000),
    conclusion: z.enum(["supported", "contradicted", "mixed", "insufficient"]),
    coverageClaim: z.enum(["none", "bounded", "exhaustive"]),
    provenanceLocator: z.string().min(1).max(4_000)
  })).min(1).max(50_000)
});

export type EvaluateComparativeResearchFixtureInput = z.infer<typeof evaluateComparativeResearchFixtureSchema>;

/** Execute Scholar's finite, offline gold-corpus regression suite. */
export const runScholarGoldCorpusBenchmarkSchema = z.object({
  mutation: z.enum([
    "drop_conflicting_trial",
    "mis-cite_retraction",
    "force_causal_overclaim"
  ]).nullable().optional()
});

export type RunScholarGoldCorpusBenchmarkInput = z.infer<typeof runScholarGoldCorpusBenchmarkSchema>;

const externalCaptureOutputSchema = z.object({
  retrievedSourceIds: z.array(z.string().min(1)).max(50_000),
  attemptedSourceIds: z.array(z.string().min(1)).max(50_000),
  inaccessibleSourceIds: z.array(z.string().min(1)).max(50_000),
  failedSourceIds: z.array(z.string().min(1)).max(50_000),
  claimAssessments: z.array(z.object({
    claimId: z.string().min(1),
    verdict: z.enum(["supported", "contradicted", "uncertain"]),
    citedSourceIds: z.array(z.string().min(1)).max(50_000)
  })).max(10_000),
  conclusion: z.enum(["supported", "contradicted", "mixed", "insufficient"]),
  coverageClaim: z.enum(["none", "bounded", "exhaustive"])
});

export const evaluateExternalComparativeCapturesSchema = z.object({
  captures: z.array(z.object({
    captureVersion: z.literal(1),
    captureId: z.string().min(1).max(300),
    packId: z.literal("scholar-external-comparative-capture"),
    packVersion: z.literal("1.1.0"),
    packDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    caseId: z.string().min(1).max(300),
    capturedAt: z.string().datetime({ offset: true }),
    system: z.object({
      systemId: z.string().min(1).max(300),
      productName: z.string().min(1).max(300),
      systemVersion: z.string().min(1).max(300),
      accessSurface: z.enum(["web", "api", "desktop", "other"])
    }),
    observer: z.object({
      observerId: z.string().min(1).max(300),
      captureMethod: z.enum(["manual", "automated_harness"]),
      attestation: z.literal("observer_attested_external_output_not_independently_verified")
    }),
    sourceUniverse: z.object({ id: z.string().min(1), sourceIds: z.array(z.string().min(1)).max(50_000) }),
    provenance: z.object({
      artifactLocator: z.string().min(1).max(4_000),
      artifactDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
      rawOutput: z.string().min(1).max(5_000_000),
      rawOutputDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/)
    }),
    output: externalCaptureOutputSchema,
    integrityDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/)
  })).min(1).max(10_000)
});

export type EvaluateExternalComparativeCapturesInput = z.infer<typeof evaluateExternalComparativeCapturesSchema>;

export const evaluateBioAsqRetrievalSchema = z.object({
  dataset: z.object({
    questions: z.array(z.object({
      id: z.string().min(1).max(300),
      body: z.string().min(1).max(50_000),
      documents: z.array(z.string().min(1).max(2_000)).max(50_000)
    })).min(1).max(100_000)
  }),
  runs: z.array(z.object({
    questionId: z.string().min(1).max(300),
    retrievedDocuments: z.array(z.string().min(1).max(2_000)).max(10),
    systemId: z.string().min(1).max(300),
    runId: z.string().min(1).max(300),
    provenanceLocator: z.string().min(1).max(4_000),
    datasetDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/)
  })).max(100_000)
});

export type EvaluateBioAsqRetrievalInput = z.infer<typeof evaluateBioAsqRetrievalSchema>;

export const runScholarBioAsqSampleSchema = z.object({
  dataset: evaluateBioAsqRetrievalSchema.shape.dataset,
  maxQuestions: z.number().int().min(1).max(100),
  publicationDateEnd: z.string().regex(/^\d{4}\/\d{2}\/\d{2}$/).optional(),
  externalDiscoveryApproved: z.literal(true)
});

export type RunScholarBioAsqSampleInput = z.infer<typeof runScholarBioAsqSampleSchema>;

const verificationRunIdentitySchema = z.object({
  runId: z.string().min(1).max(300),
  executionBoundaryId: z.string().min(1).max(300),
  providerId: z.string().min(1).max(300),
  modelId: z.string().min(1).max(300)
});

/**
 * Caller-attested verifier record executed outside the generator context.
 * This audit path is intentionally non-promotable: only the server-observed
 * orchestration path can bind trusted execution identities and issue a V0 receipt.
 */
export const submitIndependentVerificationSchema = z.object({
  projectId: z.string().min(1),
  assignmentId: z.string().min(1).max(300),
  epistemicObjectId: z.string().min(1).max(300),
  passageIds: z.array(z.string().min(1).max(300)).min(1).max(500),
  generatedBy: verificationRunIdentitySchema,
  verifiedBy: verificationRunIdentitySchema,
  isolation: z.object({
    generatorTranscriptIncluded: z.boolean(),
    generatorRationaleIncluded: z.boolean(),
    evidenceSetLockedBeforeVerification: z.boolean()
  }),
  decision: z.object({
    verdict: z.enum(["supported", "contradicted", "uncertain"]),
    citedPassageIds: z.array(z.string().min(1).max(300)).max(500),
    rationale: z.string().min(1).max(20_000)
  }),
  completedAt: z.string().datetime({ offset: true })
});

export type SubmitIndependentVerificationInput = z.infer<typeof submitIndependentVerificationSchema>;

export const createForecastShadowSchema = z.object({
  projectId: z.string().min(1),
  epistemicObjectId: z.string().min(1),
  statement: z.string().min(12).max(20_000),
  probability: z.number().finite().gt(0).lt(1),
  resolverUri: z.string().url(),
  resolvesAt: z.string().datetime({ offset: true }),
  resolutionRule: z.string().min(12).max(20_000),
  forecastMode: z.literal("genuine_binary"),
  isCounterfactual: z.literal(false).optional(),
  isSham: z.literal(false).optional(),
  provenance: z.object({
    origin: z.enum(["external", "machine", "owner", "other"]),
    locator: z.string().min(1).max(2_000)
  })
});

const forecastEvidenceSchema = z.object({
  uri: z.string().min(1).max(4_000),
  description: z.string().min(3).max(10_000),
  digest: z.string().min(6).max(500).optional()
});

export const resolveForecastShadowSchema = z.object({
  projectId: z.string().min(1),
  forecastId: z.string().min(1),
  outcome: z.boolean(),
  sourceUri: z.string().min(1).max(4_000),
  evidence: z.array(forecastEvidenceSchema).min(1).max(100),
  earlyResolution: z.object({
    basis: z.string().min(12).max(10_000),
    auditUri: z.string().min(1).max(4_000),
    auditorIdentity: z.string().min(3).max(1_000),
    independentlyAudited: z.literal(true)
  }).optional()
});

export const voidForecastShadowSchema = z.object({
  projectId: z.string().min(1),
  forecastId: z.string().min(1),
  reason: z.string().min(12).max(10_000),
  evidenceUri: z.string().min(1).max(4_000)
});

export type CreateForecastShadowRequest = z.infer<typeof createForecastShadowSchema>;
export type ResolveForecastShadowRequest = z.infer<typeof resolveForecastShadowSchema>;
export type VoidForecastShadowRequest = z.infer<typeof voidForecastShadowSchema>;

export const replayMethodRunSchema = z.object({
  projectId: z.string().min(1),
  runId: z.string().min(1)
});

export const ablateMethodRunSchema = z.object({
  projectId: z.string().min(1),
  runId: z.string().min(1),
  componentIds: z.array(z.string().min(1)).min(1).max(32),
  metrics: z.array(z.object({
    id: z.string().min(1),
    path: z.array(z.string().min(1)).min(1).max(20),
    min: z.number().finite(),
    max: z.number().finite(),
    direction: z.enum(["higher_is_better", "lower_is_better"])
  })).min(1).max(50),
  budget: z.object({ maxExecutions: z.number().int().min(2).max(33) }).optional(),
  design: z.object({
    kind: z.literal("randomized_interventional"),
    declarationId: z.string().min(1),
    intervention: z.string().min(1),
    assignmentMechanism: z.string().min(1),
    experimentalUnits: z.string().min(1)
  }).optional()
});
const epistemicProvenanceSchema = z.object({
  origin: z.enum(["external", "machine", "owner", "internal_red_team", "other"]),
  locator: z.string().min(1).max(2000)
});
const epistemicReceiptBaseSchema = z.object({
  id: z.string().min(1).max(200),
  claim: epistemicClaimVersionSchema,
  provenance: epistemicProvenanceSchema
});
export const epistemicReceiptSchema = z.discriminatedUnion("kind", [
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("evidence_link"),
    evidenceIds: z.array(z.string().min(1).max(300)).min(1).max(100)
  }),
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("falsifier_method"),
    falsifier: z.string().min(1).max(8000),
    methodId: z.string().min(1).max(300)
  }),
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("machine_verification"),
    verifierId: z.string().min(1).max(300),
    verificationDigest: z.string().min(1).max(1000),
    outcome: z.literal("passed")
  }),
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("forecast_shadow"),
    resolverUri: z.string().url().max(2000),
    resolvesAt: z.string().datetime({ offset: true }),
    probability: z.number().finite().gt(0).lt(1),
    isCounterfactual: z.boolean().optional()
  }),
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("owner_adjudication"),
    ownerId: z.string().min(1).max(300),
    taskClass: z.literal("owner_adjudication"),
    decisionKind: z.enum(["outcome", "preference"]),
    outcome: z.enum(["accepted", "rejected", "needs_revision"]).optional()
  }),
  epistemicReceiptBaseSchema.extend({
    kind: z.literal("negative_result"),
    observedAt: z.string().datetime({ offset: true }),
    result: z.string().min(1).max(8000)
  })
]);

export const createEpistemicObjectSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(2).max(200),
  thesisText: z.string().min(4).max(8000),
  methodRunId: z.string().min(1).optional(),
  insightReportId: z.string().min(1).optional(),
  researchLineId: z.string().min(1).optional(),
  falsifiers: z.array(z.string().min(2).max(2000)).max(20).optional(),
  rung: epistemicRungSchema.optional(),
  /** Required as speculative when methodRunId is omitted. */
  status: epistemicStatusSchema.optional()
});

export const epistemicObjectProposeSchema = z.object({
  projectId: z.string().min(1),
  kind: z.enum(["thesis", "falsifier", "rung", "status", "bind_line"]),
  thesisText: z.string().min(4).max(8000).optional(),
  falsifier: z.string().min(2).max(2000).optional(),
  rung: epistemicRungSchema.optional(),
  status: epistemicStatusSchema.optional(),
  methodRunId: z.string().min(1).optional(),
  researchLineId: z.string().min(1).optional(),
  /** Receipts are mandatory for policy-governed rung/status promotion; optional for legacy no-op transitions. */
  receipts: z.array(epistemicReceiptSchema).max(50).optional(),
  /** V4 rejects any supplied derived confidence. */
  derivedConfidence: z.number().finite().min(0).max(1).nullable().optional(),
  /** Optional server-clock override for deterministic forecast expiry evaluation. */
  evaluationAt: z.string().datetime({ offset: true }).optional(),
  clientOpId: z.string().min(4).max(120).optional()
});

export type CreateEpistemicObjectInput = z.infer<typeof createEpistemicObjectSchema>;
export type EpistemicObjectProposeInput = z.infer<typeof epistemicObjectProposeSchema>;
