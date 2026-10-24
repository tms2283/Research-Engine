import { z } from "zod";
import { zodToJsonSchema } from "./zodToJsonSchema";
import {
  chatSourcesSchema,
  conciergeRequestSchema,
  createResearchLineSchema,
  pinToResearchLineSchema,
  researchLineNodeSchema,
  updateResearchLineSchema,
  verifyDraftSchema,
  insightSynthesisSchema,
  hybridSearchSchema,
  breakthroughModeSchema,
  listThinkingMethodsSchema,
  thinkingPanelSchema,
  dialecticProtocolSchema,
  runScientificMethodSchema,
  runIndependentVerificationSchema,
  evaluateComparativeResearchFixtureSchema,
  runScholarGoldCorpusBenchmarkSchema,
  evaluateExternalComparativeCapturesSchema,
  evaluateBioAsqRetrievalSchema,
  runScholarBioAsqSampleSchema,
  submitIndependentVerificationSchema,
  createForecastShadowSchema,
  resolveForecastShadowSchema,
  voidForecastShadowSchema,
  replayMethodRunSchema,
  ablateMethodRunSchema,
  createEpistemicObjectSchema,
  epistemicObjectProposeSchema,
  postRoomTurnSchema,
  listRoomTurnsSchema,
  roomVoteSchema
} from "../../shared/contracts";
import { gapCloseSchema } from "./gapClose";
import { cognitionRegistry } from "./cognition";
import { acquisitionRequestSchema, probeAcquisitionBroker } from "./acquisitionBroker";

export type AgentToolKind = "sync" | "job";

export interface AgentToolDescriptor {
  name: string;
  description: string;
  kind: AgentToolKind;
  requiresEgress: boolean;
  refusesUngrounded: boolean;
  inputSchema: Record<string, unknown>;
  path: string;
  method: "GET" | "POST" | "PATCH";
}

const projectIdOnlySchema = z.object({ projectId: z.string().min(1) });
const lineViewSchema = z.object({
  lineId: z.string().min(1),
  view: z.enum(["pins", "outline", "todos", "gaps", "log", "compact", "full"]).optional()
});

function tool(
  name: string,
  description: string,
  options: {
    kind?: AgentToolKind;
    requiresEgress?: boolean;
    refusesUngrounded?: boolean;
    schema: unknown;
    path: string;
    method?: "GET" | "POST" | "PATCH";
  }
): AgentToolDescriptor {
  return {
    name,
    description,
    kind: options.kind || "sync",
    requiresEgress: options.requiresEgress ?? false,
    refusesUngrounded: options.refusesUngrounded ?? false,
    inputSchema: zodToJsonSchema(options.schema),
    path: options.path,
    method: options.method || "POST"
  };
}

export function listAgentTools(): AgentToolDescriptor[] {
  return [
    tool("get_capabilities", "Discover Scholar agent tools, provider mode, and broker health", {
      schema: z.object({}),
      path: "/api/agent/capabilities",
      method: "GET"
    }),
    tool("get_agent_context", "Compact project briefing for multi-step agents (token-efficient)", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/agent-context",
      method: "GET"
    }),
    tool("get_instrument", "The only authorized next move for this project. Read this before any tool that writes or leaves the machine.", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/instrument",
      method: "GET"
    }),
    tool("ask_grounded", "Ask a question grounded in project sources; refuses when ungrounded", {
      schema: chatSourcesSchema,
      path: "/api/projects/:id/ask",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("concierge", "Natural-language research orchestration (explain/research/compare/navigate)", {
      schema: conciergeRequestSchema,
      path: "/api/projects/:id/concierge",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("verify_draft", "Validate an external AI draft against project evidence; ship|revise|refuse", {
      schema: verifyDraftSchema,
      path: "/api/projects/:id/verify-draft",
      refusesUngrounded: true
    }),
    tool("list_epistemic_objects", "List Epistemic Objects (Claims) for a project", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/epistemic-objects",
      method: "GET"
    }),
    tool("create_epistemic_object", "Mint a Claim — requires methodRunId or explicit status speculative", {
      schema: createEpistemicObjectSchema,
      path: "/api/projects/:id/epistemic-objects",
      refusesUngrounded: true
    }),
    tool("get_epistemic_object", "Read a Claim / Epistemic Object by id", {
      schema: z.object({ eoId: z.string().min(1) }),
      path: "/api/epistemic-objects/:eoId",
      method: "GET"
    }),
    tool("epistemic_object_propose", "Propose a Claim transition (thesis/rung/falsifier/status/bind_line); accept|refuse with provenance", {
      schema: epistemicObjectProposeSchema.extend({ eoId: z.string().min(1) }),
      path: "/api/epistemic-objects/:eoId/transitions",
      refusesUngrounded: true
    }),
    tool("get_epistemic_timeline", "Claim transition timeline with before/after diffs", {
      schema: z.object({ eoId: z.string().min(1) }),
      path: "/api/epistemic-objects/:eoId/timeline",
      method: "GET"
    }),
    tool("export_epistemic_object", "Export Claim bundle (epistemic_object.bundle.v1)", {
      schema: z.object({ eoId: z.string().min(1) }),
      path: "/api/epistemic-objects/:eoId/export",
      method: "GET"
    }),
    tool("ablate_epistemic_object", "Heuristic method-ablation view for a Claim's MethodRun", {
      schema: z.object({ eoId: z.string().min(1) }),
      path: "/api/epistemic-objects/:eoId/ablation",
      method: "GET"
    }),
    tool("hybrid_search", "Retrieve passages with scores (evidence handles)", {
      schema: hybridSearchSchema,
      path: "/api/projects/:id/search"
    }),
    tool("insight_synthesis", "Framework-guided synthesis over project passages", {
      schema: insightSynthesisSchema,
      path: "/api/projects/:id/insights",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("list_thinking_methods", "List Thinking Methods Substrate descriptors (prompt|topology|protocol)", {
      schema: listThinkingMethodsSchema,
      path: "/api/thinking/methods",
      method: "GET"
    }),
    tool("run_breakthrough_mode", "Composed pathway: topology gaps → creative pack → adversarial pack with MethodRun provenance", {
      schema: breakthroughModeSchema,
      path: "/api/projects/:id/thinking/breakthrough",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("run_thinking_panel", "Run a closed panel of thinking methods as separate artifacts. Disagreement stays unresolved and depth is presentation only.", {
      schema: thinkingPanelSchema,
      path: "/api/projects/:id/thinking/panel",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("run_dialectic_protocol", "Thesis, then antithesis, then synthesis on the same passages. The synthesis does not verify the claim.", {
      schema: dialecticProtocolSchema,
      path: "/api/projects/:id/thinking/dialectic",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("run_scientific_method", "Execute screening, study-identity, risk-of-bias, meta-analysis/sensitivity, Bayesian, causal-DAG/effect-estimation, or formal-argument methods with a durable MethodRun receipt", {
      schema: runScientificMethodSchema,
      path: "/api/projects/:id/thinking/scientific",
      refusesUngrounded: true
    }),
    tool("submit_independent_verification", "Submit a caller-attested external verifier record for audit; Scholar locks evidence and retains results, but this manual path is deliberately non-promotable without trusted identity authority", {
      schema: submitIndependentVerificationSchema,
      path: "/api/projects/:id/verification/independent",
      refusesUngrounded: true
    }),
    tool("run_independent_verification", "Let Scholar launch a fresh isolated verifier from an exact Claim and locked passages; identities and isolation are server-observed rather than caller-asserted", {
      schema: runIndependentVerificationSchema,
      path: "/api/projects/:id/verification/independent/run",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("evaluate_comparative_research_fixture", "Score captured research-system runs on Scholar's versioned finite-universe conflict, retraction, and causal-overreach fixtures without claiming open-world exhaustiveness", {
      schema: evaluateComparativeResearchFixtureSchema,
      path: "/api/evals/research/comparative/run",
      refusesUngrounded: true
    }),
    tool("run_scholar_gold_corpus_benchmark", "Run Scholar's deterministic finite-corpus regression through native grounding, appraisal, study-identity, causal, and formal-reasoning modules; this does not claim open-world corpus recall", {
      schema: runScholarGoldCorpusBenchmarkSchema,
      path: "/api/evals/research/scholar-gold/run",
      refusesUngrounded: true
    }),
    tool("evaluate_external_research_captures", "Validate tamper-evident, observer-attested outputs captured from external research products and score them on the exact finite comparative fixture; Scholar does not claim these captures are independently authenticated", {
      schema: evaluateExternalComparativeCapturesSchema,
      path: "/api/evals/research/external-capture/evaluate",
      refusesUngrounded: true
    }),
    tool("evaluate_bioasq_retrieval", "Score one captured system on a user-supplied official BioASQ Task-B dataset using bounded document Recall@10 and MAP@10; dataset provenance remains bound by digest and externally attested", {
      schema: evaluateBioAsqRetrievalSchema,
      path: "/api/evals/research/bioasq/retrieval/evaluate",
      refusesUngrounded: true
    }),
    tool("run_scholar_bioasq_sample", "With explicit external-discovery approval, run up to 100 questions from a user-supplied official BioASQ dataset through Scholar's actual PubMed metadata discovery adapter and return Recall@10, MAP@10, and provider coverage diagnostics", {
      schema: runScholarBioAsqSampleSchema,
      path: "/api/evals/research/bioasq/retrieval/run-scholar-sample",
      requiresEgress: true,
      refusesUngrounded: true
    }),
    tool("create_forecast_shadow", "Create an immutable, resolvable binary forecast for an exact Claim version and receive a V2-compatible receipt", {
      schema: createForecastShadowSchema,
      path: "/api/projects/:id/forecasts",
      refusesUngrounded: true
    }),
    tool("resolve_forecast_shadow", "Resolve a matured forecast with durable outcome evidence and proper calibration scores", {
      schema: resolveForecastShadowSchema,
      path: "/api/projects/:id/forecasts/:forecastId/resolve",
      refusesUngrounded: true
    }),
    tool("void_forecast_shadow", "Void an unresolvable forecast with a durable reason and evidence URI; void forecasts are never scored", {
      schema: voidForecastShadowSchema,
      path: "/api/projects/:id/forecasts/:forecastId/void",
      refusesUngrounded: true
    }),
    tool("replay_method_run", "Re-execute a replayable native MethodRun against exact stored inputs and current content-addressed evidence; persist drift or debt", {
      schema: replayMethodRunSchema,
      path: "/api/projects/:id/thinking/runs/:runId/replay",
      refusesUngrounded: true
    }),
    tool("ablate_method_run", "Actually re-execute declared MethodRun removals with bounded outcome metrics; retain failed variants and refuse heuristic causality", {
      schema: ablateMethodRunSchema,
      path: "/api/projects/:id/thinking/runs/:runId/ablate",
      refusesUngrounded: true
    }),
    tool("create_research_line", "Create a durable multi-step working set (Research Line)", {
      schema: createResearchLineSchema,
      path: "/api/projects/:id/research-lines"
    }),
    tool("update_research_line", "Update Research Line title/goal/status/budget", {
      schema: updateResearchLineSchema.extend({ lineId: z.string().min(1) }),
      path: "/api/research-lines/:lineId",
      method: "PATCH"
    }),
    tool("pin_evidence", "Pin an evidence handle to a Research Line (idempotent via clientOpId)", {
      schema: pinToResearchLineSchema.extend({ lineId: z.string().min(1) }),
      path: "/api/research-lines/:lineId/pins"
    }),
    tool("add_line_node", "Add outline/todo/gap/decision node to a Research Line", {
      schema: researchLineNodeSchema.extend({ lineId: z.string().min(1) }),
      path: "/api/research-lines/:lineId/nodes"
    }),
    tool("get_research_line", "Read a Research Line view (pins|outline|todos|gaps|log|compact|full)", {
      schema: lineViewSchema,
      path: "/api/research-lines/:lineId",
      method: "GET"
    }),
    tool("close_structural_gap", "Detect a graph structural gap and draft an Auto Research outline onto a Research Line", {
      schema: gapCloseSchema,
      path: "/api/projects/:id/gap-close",
      kind: "job"
    }),
    tool("understanding_meter", "Library vs mastery scores and study/research recommendations", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/learning/understanding",
      method: "GET"
    }),
    tool("export_memorylog_shaped", "Export activity + Research Line events in MemoryLog-shaped JSON (local Track A)", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/memory-export",
      method: "GET"
    }),
    tool("list_agent_jobs", "List agent runs + acquisition health in a uniform job envelope", {
      schema: projectIdOnlySchema,
      path: "/api/projects/:id/agent/jobs",
      method: "GET"
    }),
    tool("get_agent_job", "Poll a single agent job (agent_run)", {
      schema: z.object({ kind: z.literal("agent_run"), id: z.string().min(1) }),
      path: "/api/agent/jobs/{kind}/{id}",
      method: "GET"
    }),
    tool("cancel_agent_job", "Cancel a queued acquisition job or stop an agent_run", {
      schema: z.object({ kind: z.enum(["agent_run", "acquisition_capture"]), id: z.string().min(1) }),
      path: "/api/agent/jobs/{kind}/{id}/cancel"
    }),
    tool("enqueue_acquisition", "Queue OmniDL capture/ingest as a background job (poll for result)", {
      schema: acquisitionRequestSchema,
      path: "/api/projects/:id/acquisition/jobs",
      kind: "job"
    }),
    tool("post_room_turn", "Post a room turn on a project, or on one research line when lineId is set. A challenge uses relation fault. An answer uses relation reply. Reproduce and supersede use those relations. A vote is not this tool and does not decide whether the claim counts.", {
      schema: postRoomTurnSchema,
      path: "/api/projects/:id/room/turns"
    }),
    tool("list_unanswered_room_turns", "List room turns this author has not answered. Pass lineId to stay on one research line. The project is the visibility boundary.", {
      schema: listRoomTurnsSchema,
      path: "/api/projects/:id/room/turns",
      method: "GET"
    }),
    tool("cast_room_vote", "Optional up or down vote on a room turn. The vote does not change whether the claim counts.", {
      schema: roomVoteSchema,
      path: "/api/projects/:id/room/turns/:turnId/votes"
    })
  ];
}

export async function getAgentCapabilities() {
  const providers = cognitionRegistry.listProviders();
  const active = providers.find((provider) => provider.active);
  const acquisition = await probeAcquisitionBroker();
  const tools = listAgentTools();
  return {
    version: 1,
    operatingContract:
      "An external AI may plan and speak, but it may only claim what Scholar can ground, and it may only persist what Scholar accepts with provenance.",
    cognition: {
      activeProviderId: active?.id ?? "none",
      providers
    },
    acquisition: {
      ok: acquisition.reachable,
      status: acquisition.reachable ? "reachable" : "offline",
      note: acquisition.message,
      baseUrl: acquisition.baseUrl
    },
    defaults: {
      localOnly: true,
      idempotencyHeader: "Idempotency-Key",
      clientOpIdField: "clientOpId",
      budgetFields: ["maxEgressBytes", "maxCloudCalls", "maxCaptureJobs", "autonomy"]
    },
    tools: tools.map((entry) => ({
      name: entry.name,
      description: entry.description,
      kind: entry.kind,
      requiresEgress: entry.requiresEgress,
      refusesUngrounded: entry.refusesUngrounded,
      path: entry.path,
      method: entry.method
    })),
    toolCount: tools.length
  };
}

export function getAgentToolSchemas() {
  return {
    version: 1,
    tools: listAgentTools()
  };
}
