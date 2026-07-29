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
  "allow_configured_providers",
  "unrestricted"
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
  trustFilter: z.array(z.string()).optional()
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
  egress: egressControlSchema.optional(),
  chatStyle: z.string().optional(),
  responseLength: z.string().optional(),
  customInstruction: z.string().optional()
});

export const conciergeRequestSchema = z.object({
  projectId: z.string().min(1),
  input: z.string().min(2).max(4000),
  intentOverride: z.enum(["explain", "research", "compare", "navigate"]).optional(),
  frameworkId: z.string().min(1).max(80).optional(),
  egress: egressControlSchema.optional()
});

export const insightSynthesisSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(4).max(4000),
  mode: z.enum(["standard", "serendipity", "breakthrough"]).default("breakthrough"),
  frameworkIds: z.array(z.string().min(1).max(80)).max(6).optional(),
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional(),
  crossProjectIds: z.array(z.string().min(1).max(120)).max(3).optional(),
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
  sync: z.preprocess((value) => coerceQueryBoolean(value, true), z.boolean()),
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
  intervalMinutes: z.number().int().min(60).default(1440)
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
