import { z } from "zod";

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
  "note"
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

export const createProjectSchema = z.object({
  name: z.string().min(2).max(180),
  description: z.string().max(2000).optional(),
  defaultDepth: depthModeSchema.default("student"),
  autonomyLevel: autonomyLevelSchema.default("guided")
});

export const updateProjectSchema = z.object({
  name: z.string().min(2).max(180).optional(),
  description: z.string().max(2000).nullable().optional(),
  defaultDepth: depthModeSchema.optional(),
  autonomyLevel: autonomyLevelSchema.optional()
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
  sourceIds: z.array(z.string().min(1).max(120)).max(25).optional()
});

export const ingestSourceSchema = z.object({
  projectId: z.string().min(1),
  kind: sourceKindSchema,
  title: z.string().max(300).optional(),
  uri: z.string().url().optional(),
  content: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
}).refine((value) => value.uri || value.content, {
  message: "Either uri or content is required"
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
  passageId: z.string().optional(),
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
  goal: z.string().max(500).optional()
}).refine((value) => value.selectionId || value.text, {
  message: "selectionId or text is required"
});

export const hybridSearchSchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(1).max(500),
  limit: z.number().int().min(1).max(50).default(10),
  trustFilter: z.array(z.string()).optional()
});

export const generateArtifactSchema = z.object({
  projectId: z.string().min(1),
  type: artifactTypeSchema,
  selectionId: z.string().optional(),
  sourceIds: z.array(z.string()).optional(),
  title: z.string().max(300).optional(),
  instructions: z.string().max(4000).optional()
});

export const chatSourcesSchema = z.object({
  projectId: z.string().min(1),
  question: z.string().min(2).max(2000),
  sourceIds: z.array(z.string()).optional()
});

export const createAudioOverviewSchema = z.object({
  projectId: z.string().min(1),
  sourceIds: z.array(z.string()).optional(),
  title: z.string().max(300).optional(),
  tone: z.string().max(120).default("conversational"),
  minutes: z.number().int().min(2).max(20).default(6),
  generateAudio: z.boolean().default(false)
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

export const updateTaskSchema = z.object({
  status: z.enum(["open", "done", "blocked"])
});

export const updateClaimSchema = z.object({
  supportStatus: z.enum(["supported", "weak", "unsupported", "conflicting", "needs_verification"])
});

export const addQualitySourceSchema = z.object({
  name: z.string().min(2).max(180),
  url: z.string().min(3).max(600),
  category: z.string().min(2).max(120).default("General"),
  accessType: z.enum(["public_api", "crawlable_site", "repository", "reference"]).default("reference"),
  notes: z.string().max(1000).default(""),
  noManualSetupConfirmed: z.literal(true)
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

export const pluginManifestSchema = z.object({
  name: z.string().min(2).max(120),
  version: z.string().min(1).max(80),
  permissions: z.array(z.string()).default([]),
  capabilities: z.array(z.string()).default([])
});
