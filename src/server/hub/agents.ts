import { getDb, json, nowIso, parseJson } from "../db/index";
import { createAgentRunSchema } from "../../shared/contracts";
import { AgentStep, AutonomyLevel, EgressControl, SearchResult, AgentRunBundle, DiscoveryResult, DocumentRecord, Source } from "../../shared/types";
import {
  id,
  rowAgentRun,
  rowAgentStep,
  Row
} from "./common";
import { recordActivity } from "./activity";
import { getProject } from "./projects";
import { hybridSearch } from "./retrieval";
import { buildInstrumentReading } from "./instrument";
import { FIRST_RUN_CONTRACT, GUIDED_CONTRACT } from "../../shared/deskContract";
import { runInsightSynthesis, selectDiversePassages, selectDiversePassagesAcrossProjects } from "./insightEngine";
import { buildPresentationPrompt, roleProcedure } from "./thinking/panelPlan";
import { formatPanelFindings, runThinkingPanel } from "./thinking/panelRunner";
import { runTopologyScan } from "./thinking/topologyRunner";
import { createAutoResearchReportArtifact } from "./autoResearchReport";
import { createAgentRunReportArtifact } from "./agentRunReport";
import { clearAgentRunStream, publishAgentRunEvent } from "./autoResearchStream";
import type { AutoResearchCoverageDetail, AutoResearchOutlineNode } from "../../shared/types";
import { callGemini } from "./providers";
import { discoverObscureAcademic } from "./academicObscure";
import { discoverSources } from "./sourceDiscovery";
import { createCoverageLedger, recordCoverageAttempt, type CoverageLedgerSnapshot, type SearchAttemptStatus } from "./coverageLedger";
import { snowballCitations } from "./citationSnowball";
import { ingestSource } from "./ingestion";
import { 
  resolveEgressControl, 
  makeEgressDecision, 
  approximateBytesForPrompt, 
  canUseProviderEgress, 
  isProviderCapabilityEnabled,
  prepareTextForEgress,
  canUseProjectExternalEgress
} from "./egress";
export function getAgentRun(runId: string): AgentRunBundle {
  const db = getDb();
  const run = db.prepare("select id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at from agent_runs where id = ?").get(runId) as Row | undefined;
  if (!run) throw new Error("Agent run not found");

  const steps = db.prepare("select id, run_id, role, status, input_json, output_json, created_at, updated_at, completed_at from agent_steps where run_id = ? order by created_at").all(runId).map((step) => rowAgentStep(step as Row));
  return { run: rowAgentRun(run), steps };
}

export function listAgentRuns(projectId: string) {
  return getDb().prepare("select id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at from agent_runs where project_id = ? order by created_at desc limit 100").all(projectId).map((row) => rowAgentRun(row as Row));
}


export function updateAgentRun(runId: string, status: "running" | "paused" | "stopped" | "completed") {
  getDb().prepare("update agent_runs set status = ?, updated_at = ? where id = ?").run(status, nowIso(), runId);
  return getAgentRun(runId);
}

function assertSearchOpen(projectId: string) {
  const reading = buildInstrumentReading(projectId);
  const searchComplete = Boolean((reading.library as { searchComplete: boolean }).searchComplete);
  if (searchComplete) {
    throw new Error("Instrument reported a completed search. The session stops.");
  }
  return reading;
}

function deskStepInput(goal: string, autonomy: AutonomyLevel, reading: ReturnType<typeof buildInstrumentReading>) {
  return {
    goal,
    pipeline: "fixed_script",
    catalog: "http_tools",
    contract: FIRST_RUN_CONTRACT,
    instrument: {
      moveId: reading.move.id,
      searchComplete: false,
      agentMayEgress: reading.custody.agentMayEgress,
      agentMayFetch: reading.custody.agentMayFetch
    },
    ...(autonomy === "guided" ? { guided: GUIDED_CONTRACT } : {})
  };
}

export async function createAgentRun(input: unknown) {
  const parsed = createAgentRunSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const runId = id("run");
  const reading = assertSearchOpen(parsed.projectId);
  const budget = {
    ...parsed.budgetJson,
    pipeline: "fixed_script",
    catalog: "http_tools",
    contract: FIRST_RUN_CONTRACT,
    instrument: {
      moveId: reading.move.id,
      searchComplete: false,
      agentMayEgress: reading.custody.agentMayEgress,
      agentMayFetch: reading.custody.agentMayFetch
    },
    ...(parsed.autonomyLevel === "guided" ? { guided: GUIDED_CONTRACT } : {})
  };

  db.prepare(`
    insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, parsed.projectId, parsed.goal, parsed.autonomyLevel, "running", json(budget), timestamp, timestamp);

  // Insert the first step as 'running' immediately so getAgentRun returns it.
  // The six roles stay a script. Scout is still the first step.
  db.prepare(`
    insert into agent_steps (id, run_id, role, status, input_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(id("step"), runId, "scout", "running", json(deskStepInput(parsed.goal, parsed.autonomyLevel, reading)), timestamp, timestamp);

  recordActivity(parsed.projectId, "agent_run_created", `Started agent run "${parsed.goal}"`, "agent_run", runId, {
    autonomyLevel: parsed.autonomyLevel
  });

  // Start background execution
  void runAgentExecutionLoop(runId, parsed.projectId, parsed.goal, parsed.autonomyLevel);

  return getAgentRun(runId);
}

export async function approveAgentStep(stepId: string) {
  const db = getDb();
  const step = db.prepare("select * from agent_steps where id = ?").get(stepId) as Row | undefined;
  if (!step) throw new Error("Agent step not found");
  if (step.status !== "waiting_approval") throw new Error("Step does not require approval");

  const runId = String(step.run_id);
  const run = getAgentRun(runId);
  db.prepare("update agent_steps set status = ?, updated_at = ? where id = ?").run("completed", nowIso(), stepId);
  
  // Set run back to running
  updateAgentRun(runId, "running");

  // Resume loop
  void runAgentExecutionLoop(runId, run.run.projectId, run.run.goal, run.run.autonomyLevel);

  return getAgentRun(runId);
}

async function runAgentExecutionLoop(runId: string, projectId: string, goal: string, autonomy: AutonomyLevel) {
  const roles: Array<"scout" | "structurer" | "skeptic" | "synthesizer" | "explainer" | "visualizer"> = [
    "scout", "structurer", "skeptic", "synthesizer", "explainer", "visualizer"
  ];

  const runRow = getDb().prepare("select budget_json from agent_runs where id = ?").get(runId) as { budget_json: string } | undefined;
  const budgetJson = parseJson(runRow?.budget_json ?? "{}", {}) as Record<string, unknown>;

  try {
    if (budgetJson.mode === "auto_research") {
      await runAutoResearchExecutionLoop(runId, projectId, goal, autonomy, budgetJson);
      return;
    }

    for (const role of roles) {
      const db = getDb();
      // Use a fresh read for every loop check
      const existing = db.prepare("select id, status from agent_steps where run_id = ? and role = ?").get(runId, role) as { id: string, status: string } | undefined;
      
      if (existing?.status === "completed") continue;
      
      const needsApproval = autonomy !== "full" && ["scout", "synthesizer"].includes(role);

      if (!existing) {
        const stepId = id("step");
        const timestamp = nowIso();
        
        db.prepare(`
          insert into agent_steps (id, run_id, role, status, input_json, created_at, updated_at)
          values (?, ?, ?, ?, ?, ?, ?)
        `).run(stepId, runId, role, "running", json(deskStepInput(goal, autonomy, assertSearchOpen(projectId))), timestamp, timestamp);

        publishAgentRunEvent(runId, "node_start", { nodeId: role, label: role, role });

        // Tick delay for state visibility
        await new Promise(resolve => setTimeout(resolve, 0));

        const result = await executeAgentRole(projectId, role, goal, budgetJson);
        
        db.prepare(`
          update agent_steps 
          set status = ?, output_json = ?, completed_at = ?, updated_at = ?
          where id = ?
        `).run(needsApproval ? "waiting_approval" : "completed", json(result), nowIso(), nowIso(), stepId);

        publishAgentRunEvent(runId, "node_step", {
          nodeId: role,
          label: role,
          action: needsApproval ? "waiting_approval" : "completed",
          status: needsApproval ? "waiting_approval" : "completed",
          summary: String((result as { summary?: string }).summary || "")
        });

        if (needsApproval) {
          updateAgentRun(runId, "paused");
          publishAgentRunEvent(runId, "run_paused", { runId, reason: "approval_required" });
          return; // Stop and wait for user
        }
      } else if (existing.status === "running") {
        const result = await executeAgentRole(projectId, role, goal, budgetJson);
        const needsApproval = autonomy !== "full" && ["scout", "synthesizer"].includes(role);

        db.prepare(`
          update agent_steps 
          set status = ?, output_json = ?, completed_at = ?, updated_at = ?
          where id = ?
        `).run(needsApproval ? "waiting_approval" : "completed", json(result), nowIso(), nowIso(), existing.id);

        publishAgentRunEvent(runId, "node_step", {
          nodeId: role,
          label: role,
          action: needsApproval ? "waiting_approval" : "completed",
          status: needsApproval ? "waiting_approval" : "completed",
          summary: String((result as { summary?: string }).summary || "")
        });

        if (needsApproval) {
          updateAgentRun(runId, "paused");
          publishAgentRunEvent(runId, "run_paused", { runId, reason: "approval_required" });
          return;
        }
      } else if (existing.status === "waiting_approval") {
        return; // Still waiting
      }
    }

    const finalRun = getAgentRun(runId);
    const report = await createAgentRunReportArtifact(projectId, runId, goal, finalRun.steps);
    updateAgentRun(runId, "completed");
    publishAgentRunEvent(runId, "run_complete", {
      runId,
      artifactId: report.artifactId,
      insightReportId: report.insightReportId
    });
    clearAgentRunStream(runId);
  } catch (error) {
    console.error(`Agent run ${runId} failed:`, error);
    // Be careful here: if the run was deleted, updateAgentRun will throw
    try {
      updateAgentRun(runId, "stopped");
    } catch {
      // Ignore if run is gone
    }
  }
}

async function runAutoResearchExecutionLoop(
  runId: string,
  projectId: string,
  goal: string,
  autonomy: AutonomyLevel,
  budgetJson: Record<string, unknown>
) {
  const outline = Array.isArray(budgetJson.selectedOutline)
    ? budgetJson.selectedOutline as AutoResearchOutlineNode[]
    : [];
  const smartMode = Boolean(budgetJson.smartMode);
  const advanced = (budgetJson.advanced ?? {}) as {
    coverageThreshold?: number;
    breadth?: number;
    sourceMode?: "mixed" | "internal_only" | "external_only";
  };
  const threshold = typeof advanced.coverageThreshold === "number" ? advanced.coverageThreshold : 0.7;
  const coverageDetails = (budgetJson.coverageDetails ?? {}) as Record<string, AutoResearchCoverageDetail>;
  const topic = String(budgetJson.topic || goal.replace(/^Auto research run:\s*/i, "").split(".")[0] || "topic");
  const nodeResults: Array<Record<string, unknown>> = [];
  const db = getDb();
  let coverageLedger = budgetJson.coverageLedger as CoverageLedgerSnapshot | undefined;
  if (!coverageLedger) {
    coverageLedger = createCoverageLedger({
      declaredSourceUniverses: [{ id: "web", sourceClass: "web", sourceIds: [] }, { id: "academic", sourceClass: "academic", sourceIds: [] }],
      queryFamilies: outline.map((node) => ({ id: node.id, label: node.label })),
      maximumAttempts: Number(budgetJson.maxProviderCalls) || 8
    });
  }
  let externalCandidates = Array.isArray(budgetJson.externalDiscoveryCandidates)
    ? budgetJson.externalDiscoveryCandidates as Array<Record<string, unknown>>
    : [];
  let externalAcquisitionAttempts = Array.isArray(budgetJson.externalAcquisitionAttempts)
    ? budgetJson.externalAcquisitionAttempts as AutoResearchAcquisitionAttempt[]
    : [];

  const persistCoverageState = (planStatus?: string) => {
    db.prepare("update agent_runs set budget_json = ?, updated_at = ? where id = ?").run(json({
      ...budgetJson,
      coverageLedger,
      externalDiscoveryCandidates: externalCandidates,
      externalAcquisitionAttempts,
      externalDiscoveryPlan: {
        ...(budgetJson.externalDiscoveryPlan as Record<string, unknown> ?? {}),
        ...(planStatus ? { status: planStatus } : {})
      }
    }), nowIso(), runId);
  };

  // Non-full runs deliberately retain an unsearched ledger plus a proposal. The
  // normal node approval flow remains the point at which a user can authorize work.
  if (autonomy !== "full" && advanced.sourceMode !== "internal_only") persistCoverageState("proposed_not_attempted");

  for (const node of outline) {
    const role = `auto_node:${node.id}`;
    const existing = db.prepare("select id, status from agent_steps where run_id = ? and role = ?").get(runId, role) as { id: string; status: string } | undefined;
    if (existing?.status === "completed") {
      const row = db.prepare("select output_json from agent_steps where id = ?").get(existing.id) as { output_json: string } | undefined;
      if (row?.output_json) nodeResults.push(parseJson(row.output_json, {}));
      continue;
    }
    if (existing?.status === "waiting_approval") {
      updateAgentRun(runId, "paused");
      return;
    }

    const stepId = existing?.id || id("step");
    const timestamp = nowIso();
    if (!existing) {
      db.prepare(`
        insert into agent_steps (id, run_id, role, status, input_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?)
      `).run(stepId, runId, role, "running", json({ nodeId: node.id, label: node.label }), timestamp, timestamp);
      publishAgentRunEvent(runId, "node_start", { nodeId: node.id, label: node.label, role });
    }

    await new Promise((resolve) => setTimeout(resolve, 0));
    const result = await executeAutoResearchNode(projectId, node, smartMode, threshold, coverageDetails[node.id]);
    nodeResults.push(result);

    const needsApproval = autonomy !== "full" && result.action === "gap_fill";
    db.prepare(`
      update agent_steps
      set status = ?, output_json = ?, completed_at = ?, updated_at = ?
      where id = ?
    `).run(needsApproval ? "waiting_approval" : "completed", json(result), nowIso(), nowIso(), stepId);

    publishAgentRunEvent(runId, "node_step", {
      nodeId: node.id,
      label: node.label,
      action: result.action,
      status: needsApproval ? "waiting_approval" : "completed",
      summary: result.summary
    });

    if (needsApproval) {
      updateAgentRun(runId, "paused");
      publishAgentRunEvent(runId, "run_paused", { runId, reason: "approval_required" });
      return;
    }
  }

  if (autonomy === "full" && advanced.sourceMode !== "internal_only") {
    const gaps = nodeResults.filter((result) =>
      result.action === "gap_fill" && (!Array.isArray(result.linkedHits) || result.linkedHits.length === 0)
    );
    if (gaps.length > 0) {
      const discovery = await discoverAutoResearchCandidates({
        projectId,
        topic,
        gaps,
        breadth: advanced.breadth || 2,
        maxProviderCalls: Number(budgetJson.maxProviderCalls) || 8,
        ledger: coverageLedger,
        onProgress: (nextLedger, candidates) => {
          coverageLedger = nextLedger;
          externalCandidates = candidates;
          persistCoverageState(nextLedger.assessment.decision.action === "stop" ? "budget_exhausted" : "running");
        }
      });
      coverageLedger = discovery.ledger;
      externalCandidates = discovery.candidates;
      budgetJson.externalDiscoveryPlan = {
        ...(budgetJson.externalDiscoveryPlan as Record<string, unknown> ?? {}),
        providerAttemptsRecorded: coverageLedger.attempts.length,
        atomicBatchOverrunCount: discovery.atomicBatchOverrunCount,
        status: coverageLedger.assessment.decision.action === "stop" ? "budget_exhausted" : "completed"
      };
      const candidateFamilyIds = new Map(externalCandidates.map((candidate) => [String(candidate.sourceId || ""), String(candidate.queryFamilyId || "")]));
      const scholarlySeeds = externalCandidates
        .filter((candidate) => typeof candidate.sourceId === "string" && typeof candidate.sourceProvider === "string")
        .map((candidate) => ({
          sourceId: String(candidate.sourceId),
          sourceProvider: String(candidate.sourceProvider),
          title: String(candidate.title || "Untitled scholarly candidate"),
          uri: typeof candidate.uri === "string" ? candidate.uri : null
        }));
      const providerAttemptBudget = Math.min(
        Number(budgetJson.maxProviderCalls) || 8,
        coverageLedger.definition.maximumAttempts ?? (Number(budgetJson.maxProviderCalls) || 8)
      );
      const remainingFetchBudget = Math.max(0, providerAttemptBudget - coverageLedger.attempts.length);
      if (scholarlySeeds.length > 0 && remainingFetchBudget > 0) {
        const snowball = await snowballCitations({
          seeds: scholarlySeeds,
          maximumDepth: Math.min(3, Math.max(1, Number((budgetJson.advanced as { depth?: number } | undefined)?.depth) || 1)),
          maximumResults: Math.min(24, Math.max(2, (advanced.breadth || 2) * 3)),
          maximumFetches: remainingFetchBudget,
          perExpansionLimit: Math.min(8, Math.max(2, advanced.breadth || 2))
        });
        for (const attempt of snowball.attempts) {
          coverageLedger = recordCoverageAttempt(coverageLedger, {
            id: `auto_snowball_${coverageLedger.attempts.length + 1}_${attempt.direction}`,
            provider: `semanticscholar:citation_${attempt.direction}`,
            query: attempt.query,
            queryFamilyId: candidateFamilyIds.get(attempt.seedSourceId),
            status: attempt.status,
            startedAt: nowIso(),
            completedAt: nowIso(),
            resultSourceIds: attempt.resultSourceIds,
            failureCount: attempt.status === "failed" ? 1 : 0,
            citationSnowball: {
              direction: attempt.direction,
              depth: attempt.depth,
              seedSourceId: attempt.seedSourceId,
              expandedCitationCount: attempt.resultSourceIds.length
            }
          });
        }
        externalCandidates.push(...snowball.candidates.map((candidate) => ({
          ...candidate,
          queryFamilyId: candidateFamilyIds.get(candidate.seedSourceId) || null,
          sourceProvider: "semanticscholar",
          snowball: true
        })));
        if (snowball.limitations.length) {
          budgetJson.citationSnowballLimitations = snowball.limitations;
        }
      } else if (coverageLedger.definition.citationSnowballRequired) {
        budgetJson.citationSnowballLimitations = ["No identifiable scholarly discovery candidate was available for citation expansion."];
      }

      const maximumAcquisitionAttempts = Math.max(0, Number(
        (budgetJson.externalDiscoveryPlan as Record<string, unknown> | undefined)?.maximumAcquisitionAttempts
          ?? budgetJson.maxAcquisitionAttempts
          ?? Math.min(Number(budgetJson.maxProviderCalls) || 8, advanced.breadth || 2)
      ));
      const explicitEgress = budgetJson.externalEgressApproved === true;
      const acquisitionControl = resolveEgressControl({ approved: explicitEgress, redaction: "mask_sensitive" });
      if (maximumAcquisitionAttempts > 0 && explicitEgress && canUseProjectExternalEgress(getProject(projectId), acquisitionControl)) {
        const acquisition = await acquireAutoResearchEvidence({
          projectId,
          gaps,
          candidates: externalCandidates,
          maximumAttempts: maximumAcquisitionAttempts,
          onProgress: (attempts) => {
            externalAcquisitionAttempts = attempts;
            persistCoverageState("acquiring");
          }
        });
        externalAcquisitionAttempts = acquisition.attempts;
        for (const result of nodeResults) {
          const nodeId = String(result.nodeId || "");
          const hits = acquisition.evidenceByFamily[nodeId] ?? [];
          if (hits.length === 0) continue;
          result.newlyIngestedHits = hits.map((hit) => ({
            projectId,
            passageId: hit.passageId,
            documentId: hit.documentId,
            sourceId: hit.sourceId,
            title: hit.title,
            score: hit.score,
            content: hit.content,
            evidenceOrigin: "auto_research_remote_ingestion"
          }));
          result.sourcesUsed = [
            ...(Array.isArray(result.sourcesUsed) ? result.sourcesUsed : []),
            ...hits.map((hit) => hit.sourceId)
          ].filter((sourceId, index, all) => typeof sourceId === "string" && all.indexOf(sourceId) === index);
          result.summary = `${String(result.summary || "")} Acquired and re-retrieved ${hits.length} passage-backed external evidence excerpt(s).`.trim();
        }
        budgetJson.externalDiscoveryPlan = {
          ...(budgetJson.externalDiscoveryPlan as Record<string, unknown> ?? {}),
          acquisitionStatus: "completed",
          acquisitionAttemptsRecorded: externalAcquisitionAttempts.length
        };
      } else {
        budgetJson.externalDiscoveryPlan = {
          ...(budgetJson.externalDiscoveryPlan as Record<string, unknown> ?? {}),
          acquisitionStatus: explicitEgress ? "blocked_by_project_egress" : "not_approved",
          acquisitionAttemptsRecorded: 0
        };
      }
      const acquisitionByCandidate = new Map(
        externalAcquisitionAttempts.map((attempt) => [attempt.candidateSourceId, attempt])
      );
      for (const result of nodeResults) {
        const nodeId = String(result.nodeId || "");
        const candidates = externalCandidates.filter((candidate) => candidate.queryFamilyId === nodeId);
        if (candidates.length) {
          result.externalCandidateFindings = candidates.map((candidate) => {
            const acquisition = acquisitionByCandidate.get(String(candidate.sourceId || ""));
            return acquisition ? {
              ...candidate,
              acquisitionStatus: acquisition.status,
              acquiredSourceId: acquisition.sourceId,
              acquiredDocumentId: acquisition.documentId
            } : candidate;
          });
        }
      }
      budgetJson.externalDiscoveryPlan = {
        ...(budgetJson.externalDiscoveryPlan as Record<string, unknown> ?? {}),
        providerAttemptsRecorded: coverageLedger.attempts.length,
        status: coverageLedger.assessment.decision.action === "stop" ? "budget_exhausted" : "completed"
      };
    }
    persistCoverageState(coverageLedger.assessment.decision.action === "stop" ? "budget_exhausted" : "completed");
  }

  // autoResearchReport deliberately accepts node results only. Attach the snapshot
  // as process provenance, never as a linked source or an ingested passage.
  if (nodeResults.length > 0) {
    nodeResults[0].coverageLedger = coverageLedger;
    nodeResults[0].externalAcquisitionAttempts = externalAcquisitionAttempts;
    if (Array.isArray(budgetJson.citationSnowballLimitations)) {
      nodeResults[0].citationSnowballLimitations = budgetJson.citationSnowballLimitations;
    }
  }
  await createAutoResearchReportArtifact(projectId, runId, topic, outline, nodeResults);
  updateAgentRun(runId, "completed");
  publishAgentRunEvent(runId, "run_complete", { runId, nodeCount: outline.length });
  clearAgentRunStream(runId);
}

function candidateResultId(result: DiscoveryResult): string {
  return result.dedupeKey || result.uri || `${result.sourceId}:${result.title}`;
}

function ledgerStatus(diagnostic: { status: string; error?: string }): SearchAttemptStatus {
  if (diagnostic.status === "failed") {
    return /(?:401|403|access|blocked|denied|forbidden)/i.test(diagnostic.error || "") ? "inaccessible" : "failed";
  }
  return "succeeded";
}

export type AutoResearchAcquisitionStatus = "ingested" | "failed" | "inaccessible" | "manual_review";

export interface AutoResearchAcquisitionAttempt {
  queryFamilyId: string;
  candidateSourceId: string;
  sourceProvider: string;
  title: string;
  uri: string;
  status: AutoResearchAcquisitionStatus;
  sourceId: string | null;
  documentId: string | null;
  appraisal: Record<string, unknown> | null;
  evidenceNormalization: Record<string, unknown> | null;
  error?: string;
}

type AutoResearchIngest = (input: unknown) => Promise<{ document: DocumentRecord; source: Source }>;
type AutoResearchRetrieve = typeof hybridSearch;

function acquisitionFailureStatus(error: unknown): "failed" | "inaccessible" | "manual_review" {
  const message = error instanceof Error ? error.message : String(error);
  if (/(?:401|403|access denied|blocked|disallow|forbidden|private address|credentials|robots)/i.test(message)) {
    return "inaccessible";
  }
  if (/(?:no readable content|manual review|unsupported|metadata.only)/i.test(message)) return "manual_review";
  return "failed";
}

function acquisitionCandidates(
  gaps: Array<Record<string, unknown>>,
  candidates: Array<Record<string, unknown>>,
  maximumAttempts: number
) {
  const gapIds = gaps.map((gap) => String(gap.nodeId || "")).filter(Boolean);
  const candidatePool = candidates.filter((candidate) => {
    const uri = typeof candidate.uri === "string" ? candidate.uri : "";
    try {
      const protocol = new URL(uri).protocol;
      return (protocol === "http:" || protocol === "https:") && gapIds.includes(String(candidate.queryFamilyId || ""));
    } catch {
      return false;
    }
  });
  const selected: Array<Record<string, unknown>> = [];
  const selectedUris = new Set<string>();
  const selectedProviders = new Set<string>();

  // One candidate per family per round. Within a family, prefer an unused
  // provider so a single index cannot consume a small acquisition budget.
  while (selected.length < maximumAttempts) {
    let added = false;
    for (const gapId of gapIds) {
      if (selected.length >= maximumAttempts) break;
      const eligible = candidatePool.filter((candidate) =>
        String(candidate.queryFamilyId || "") === gapId
        && !selectedUris.has(String(candidate.uri || ""))
      );
      const candidate = eligible.find((item) => !selectedProviders.has(String(item.sourceProvider || "unknown")))
        ?? eligible[0];
      if (!candidate) continue;
      selected.push(candidate);
      selectedUris.add(String(candidate.uri));
      selectedProviders.add(String(candidate.sourceProvider || "unknown"));
      added = true;
    }
    if (!added) break;
  }
  return selected;
}

/**
 * Acquires discovery URLs as real sources, then re-runs retrieval against only
 * the successfully ingested sources. Candidate descriptions are deliberately
 * excluded from the ingestion request: remote content must be fetched by the
 * hardened ingestion boundary before it can become passage-backed evidence.
 */
export async function acquireAutoResearchEvidence(params: {
  projectId: string;
  gaps: Array<Record<string, unknown>>;
  candidates: Array<Record<string, unknown>>;
  maximumAttempts: number;
  ingest?: AutoResearchIngest;
  retrieve?: AutoResearchRetrieve;
  onProgress: (attempts: AutoResearchAcquisitionAttempt[]) => void;
}): Promise<{
  attempts: AutoResearchAcquisitionAttempt[];
  evidenceByFamily: Record<string, SearchResult[]>;
}> {
  const ingest = params.ingest ?? ingestSource;
  const retrieve = params.retrieve ?? hybridSearch;
  const attempts: AutoResearchAcquisitionAttempt[] = [];
  const sourceIdsByFamily = new Map<string, string[]>();
  const selected = acquisitionCandidates(
    params.gaps,
    params.candidates,
    Math.max(0, Math.floor(params.maximumAttempts))
  );

  for (const candidate of selected) {
    const queryFamilyId = String(candidate.queryFamilyId || "");
    const candidateSourceId = String(candidate.sourceId || candidate.uri || "unknown");
    const sourceProvider = String(candidate.sourceProvider || "unknown");
    const title = String(candidate.title || "Untitled external source");
    const uri = String(candidate.uri || "");
    try {
      const acquired = await ingest({
        projectId: params.projectId,
        kind: "web",
        title,
        uri,
        trustLabel: "web_secondary",
        metadata: {
          autoResearchAcquisition: true,
          candidateSourceId,
          candidateSourceProvider: sourceProvider,
          queryFamilyId,
          contentOrigin: "remote_fetch"
        }
      });
      const appraisal = acquired.source.metadata.sourceAppraisal && typeof acquired.source.metadata.sourceAppraisal === "object"
        ? acquired.source.metadata.sourceAppraisal as Record<string, unknown>
        : {};
      const evidenceNormalization = acquired.source.metadata.evidenceNormalization && typeof acquired.source.metadata.evidenceNormalization === "object"
        ? acquired.source.metadata.evidenceNormalization as Record<string, unknown>
        : {};
      const excluded = appraisal.retractionStatus === "retracted" || appraisal.usability === "exclude_by_default";
      const fullText = evidenceNormalization.contentState === "full_text";
      const status: AutoResearchAcquisitionStatus = !fullText || excluded ? "manual_review" : "ingested";
      attempts.push({
        queryFamilyId,
        candidateSourceId,
        sourceProvider,
        title,
        uri,
        status,
        sourceId: acquired.source.id,
        documentId: acquired.document.id,
        appraisal,
        evidenceNormalization,
        ...(!fullText ? { error: "Acquired record was not normalized as full text." } : {}),
        ...(excluded ? { error: "Source appraisal excludes this source from evidence retrieval." } : {})
      });
      if (status === "ingested") {
        sourceIdsByFamily.set(queryFamilyId, [
          ...(sourceIdsByFamily.get(queryFamilyId) ?? []),
          acquired.source.id
        ]);
      }
    } catch (error) {
      attempts.push({
        queryFamilyId,
        candidateSourceId,
        sourceProvider,
        title,
        uri,
        status: acquisitionFailureStatus(error),
        sourceId: null,
        documentId: null,
        appraisal: null,
        evidenceNormalization: null,
        error: error instanceof Error ? error.message : String(error)
      });
    }
    params.onProgress([...attempts]);
  }

  const evidenceByFamily: Record<string, SearchResult[]> = {};
  for (const gap of params.gaps) {
    const queryFamilyId = String(gap.nodeId || "");
    const sourceIds = sourceIdsByFamily.get(queryFamilyId) ?? [];
    if (!queryFamilyId || sourceIds.length === 0) continue;
    try {
      const hits = await retrieve({
        projectId: params.projectId,
        query: String(gap.label || ""),
        sourceIds,
        limit: 8,
        includeExcludedSources: false
      });
      const allowed = new Set(sourceIds);
      evidenceByFamily[queryFamilyId] = hits.filter((hit) => allowed.has(hit.sourceId));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const attempt of attempts) {
        if (attempt.queryFamilyId === queryFamilyId && attempt.status === "ingested") {
          attempt.error = `Re-retrieval failed: ${message}`;
        }
      }
      params.onProgress([...attempts]);
    }
  }
  return { attempts, evidenceByFamily };
}

export async function discoverAutoResearchCandidates(params: {
  projectId: string;
  topic: string;
  gaps: Array<Record<string, unknown>>;
  breadth: number;
  maxProviderCalls: number;
  ledger: CoverageLedgerSnapshot;
  onProgress: (ledger: CoverageLedgerSnapshot, candidates: Array<Record<string, unknown>>) => void;
}): Promise<{ ledger: CoverageLedgerSnapshot; candidates: Array<Record<string, unknown>>; atomicBatchOverrunCount: number }> {
  let ledger = params.ledger;
  const candidates: Array<Record<string, unknown>> = [];
  const maximumProviderAttempts = Math.min(
    params.maxProviderCalls,
    ledger.definition.maximumAttempts ?? params.maxProviderCalls
  );
  let atomicBatchOverrunCount = Math.max(0, ledger.attempts.length - maximumProviderAttempts);
  const familyResultIds = new Map<string, Set<string>>();
  const modeYield = new Map<string, number>();
  const normalizedGaps = params.gaps.map((gap) => ({
    queryFamilyId: String(gap.nodeId || ""),
    label: String(gap.label || params.topic)
  })).filter((gap, index, list) => gap.queryFamilyId && list.findIndex((item) => item.queryFamilyId === gap.queryFamilyId) === index);
  // Coverage-first waves prevent the first branch from consuming both classes
  // before later branches receive any attempt. Refinements are outcome-driven and
  // are not scheduled until every affordable base pass has run.
  const basePlans = (["web", "academic"] as const).flatMap((mode) =>
    normalizedGaps.map((gap) => ({
      ...gap,
      mode,
      query: `${params.topic} ${gap.label}`,
      refinement: false
    }))
  );
  const budgetExhausted = () => ledger.attempts.length >= maximumProviderAttempts
    || ledger.assessment.decision.action === "stop";

  const executePlan = async (plan: {
    queryFamilyId: string;
    label: string;
    mode: "web" | "academic";
    query: string;
    refinement: boolean;
  }): Promise<void> => {
    const startedAt = nowIso();
    try {
      const response = await discoverSources({
        projectId: params.projectId,
        query: plan.query,
        sourceMode: plan.mode,
        maxResults: Math.min(12, Math.max(1, params.breadth * 2)),
        ...(plan.mode === "academic" ? {
          perProviderLimit: Math.min(12, Math.max(10, params.breadth * 2))
        } : {}),
        // Full autonomy is the explicit run-level approval. Project egress policy is
        // still enforced by the existing sourceDiscovery seam.
        egress: { approved: true, redaction: "mask_sensitive" }
      });
      // sourceDiscovery's egress-blocked fallback is intentionally broader than
      // DiscoveryResult; candidate metadata only ever consumes real discoveries.
      const realResults = (response.results as DiscoveryResult[]).filter((result) => result.sourceId !== "local_seed");
      const familyIds = familyResultIds.get(plan.queryFamilyId) ?? new Set<string>();
      realResults.map(candidateResultId).forEach((resultId) => familyIds.add(resultId));
      familyResultIds.set(plan.queryFamilyId, familyIds);
      modeYield.set(`${plan.queryFamilyId}:${plan.mode}`, new Set(realResults.map(candidateResultId)).size);
      for (const result of realResults) {
        candidates.push({
          queryFamilyId: plan.queryFamilyId,
          query: plan.query,
          refinement: plan.refinement,
          title: result.title,
          uri: result.uri,
          sourceProvider: result.sourceId,
          sourceId: candidateResultId(result),
          description: result.description,
          status: "candidate_not_ingested"
        });
      }
      const egressBlocked = (response.diagnostics.coverageGaps as unknown[]).includes("provider_egress_blocked");
      const diagnostics = response.diagnostics.providers.length
        ? response.diagnostics.providers
        : [{
          sourceId: `${plan.mode}_discovery`,
          sourceName: `${plan.mode} discovery`,
          status: egressBlocked ? "failed" : "empty",
          resultCount: 0,
          ...(egressBlocked ? { error: "provider_egress_blocked" } : {})
        }];
      for (const diagnostic of diagnostics) {
        const providerResults = realResults.filter((result) => result.sourceId === diagnostic.sourceId);
        ledger = recordCoverageAttempt(ledger, {
          id: `auto_external_${ledger.attempts.length + 1}_${diagnostic.sourceId}`,
          provider: `${plan.mode}:${diagnostic.sourceId}`,
          query: plan.query,
          queryFamilyId: plan.queryFamilyId,
          status: ledgerStatus(diagnostic),
          startedAt,
          completedAt: nowIso(),
          resultSourceIds: providerResults.map(candidateResultId),
          failureCount: diagnostic.status === "failed" ? 1 : 0
        });
      }
      atomicBatchOverrunCount = Math.max(atomicBatchOverrunCount, ledger.attempts.length - maximumProviderAttempts);
    } catch (error) {
      ledger = recordCoverageAttempt(ledger, {
        id: `auto_external_${ledger.attempts.length + 1}_${plan.mode}_discovery`,
        provider: `${plan.mode}:${plan.mode}_discovery`,
        query: plan.query,
        queryFamilyId: plan.queryFamilyId,
        status: "failed",
        startedAt,
        completedAt: nowIso(),
        failureCount: 1
      });
      atomicBatchOverrunCount = Math.max(atomicBatchOverrunCount, ledger.attempts.length - maximumProviderAttempts);
    }
    params.onProgress(ledger, candidates);
  };

  for (const plan of basePlans) {
    if (budgetExhausted()) break;
    await executePlan(plan);
  }

  // A refinement is justified only by observed low yield. Empty searches cannot
  // establish saturation because Auto Research defines no saturation policy.
  const lowYieldGaps = normalizedGaps.filter((gap) => (familyResultIds.get(gap.queryFamilyId)?.size ?? 0) <= 1);
  const refinements = lowYieldGaps.slice(0, Math.max(0, params.breadth)).map((gap) => {
    const webYield = modeYield.get(`${gap.queryFamilyId}:web`) ?? 0;
    const academicYield = modeYield.get(`${gap.queryFamilyId}:academic`) ?? 0;
    const mode = academicYield <= webYield ? "academic" as const : "web" as const;
    return {
      ...gap,
      mode,
      query: `${params.topic} ${gap.label} evidence gaps primary sources alternative terminology`,
      refinement: true
    };
  });
  for (const plan of refinements) {
    if (budgetExhausted()) break;
    await executePlan(plan);
  }
  return { ledger, candidates, atomicBatchOverrunCount };
}

async function executeAutoResearchNode(
  projectId: string,
  node: AutoResearchOutlineNode,
  smartMode: boolean,
  threshold: number,
  coverageDetail?: AutoResearchCoverageDetail
) {
  const query = node.label;
  const coverageScore = coverageDetail?.score ?? 0;
  const linkedHits = coverageDetail?.hits ?? [];

  if (smartMode && coverageScore >= threshold) {
    return {
      nodeId: node.id,
      label: node.label,
      action: "skip",
      coverageScore,
      summary: `Skipped — workspace coverage ${Math.round(coverageScore * 100)}% meets threshold.`,
      findings: "",
      linkedHits,
      sourcesUsed: linkedHits.map((hit) => hit.sourceId)
    };
  }

  const crossProjectIds = linkedHits.map((hit) => hit.projectId).filter((pid, index, list) => pid !== projectId && list.indexOf(pid) === index).slice(0, 3);
  const workspacePassages = crossProjectIds.length
    ? await selectDiversePassagesAcrossProjects(projectId, crossProjectIds, query, 8, "standard")
    : await selectDiversePassages(projectId, query, 8, "standard");

  if (smartMode && workspacePassages.length > 0 && coverageScore >= threshold * 0.5) {
    return {
      nodeId: node.id,
      label: node.label,
      action: "link",
      coverageScore,
      summary: `Linked ${workspacePassages.length} workspace passage(s) for "${node.label}".`,
      findings: "",
      linkedHits: workspacePassages.map((passage) => ({
        projectId,
        passageId: passage.passageId,
        sourceId: passage.sourceId,
        title: passage.title,
        score: passage.score,
        content: passage.content
      })),
      sourcesUsed: workspacePassages.map((passage) => passage.sourceId)
    };
  }

  const gapPassages = await hybridSearch({ projectId, query, limit: 12 });
  const gapHits = gapPassages.map((passage) => ({
    projectId,
    passageId: passage.passageId,
    sourceId: passage.sourceId,
    title: passage.title,
    score: passage.score,
    content: passage.content
  }));

  return {
    nodeId: node.id,
    label: node.label,
    action: "gap_fill",
    coverageScore,
    summary: gapPassages.length
      ? `Retrieved ${gapPassages.length} passage(s) relevant to "${node.label.split("—").pop()?.trim() || node.label}".`
      : `No passages found for "${node.label}" — consider ingesting targeted sources.`,
    findings: "",
    linkedHits: gapHits,
    sourcesUsed: gapPassages.map((passage) => passage.sourceId)
  };
}

async function executeAgentRole(
  projectId: string,
  role: string,
  goal: string,
  budgetJson: Record<string, unknown> = {}
) {
  try {
    const project = getProject(projectId);
    const useObscureAcademic = Boolean(budgetJson.useObscureAcademic) || /academic|paper|preprint|dissertation|obscure/i.test(goal);
    const frameworkIds = Array.isArray(budgetJson.frameworkIds)
      ? budgetJson.frameworkIds.filter((item): item is string => typeof item === "string")
      : ["breakthrough_lens", "dialectical", "interdisciplinary_fusion"];

    let scoutContext = "";
    const control = resolveEgressControl(budgetJson.egress as EgressControl | undefined);
    if (role === "scout" && useObscureAcademic && canUseProjectExternalEgress(project, control)) {
      try {
        const obscure = await discoverObscureAcademic(goal, 6, "general_obscure");
        scoutContext = obscure.results
          .slice(0, 4)
          .map((result, index) => `[EXT${index + 1}] (${result.sourceName}) ${result.title} — obscure:${result.obscureScore}\n${result.description.slice(0, 240)}`)
          .join("\n\n");
      } catch {
        scoutContext = "";
      }
    }

    const passages = await hybridSearch({ projectId, query: goal, limit: 12 });
    const procedure = roleProcedure(role);

    if (procedure.kind === "framework") {
      try {
        const report = await runInsightSynthesis({
          projectId,
          prompt: goal,
          mode: "standard",
          frameworkIds: [procedure.frameworkId],
          maxPassages: 12
        });
        return {
          summary: `${procedure.frameworkId} method (grounding ${Math.round(report.groundingScore * 100)}%).`,
          findings: report.synthesisMarkdown,
          sourcesUsed: [...new Set(report.passages.map((passage) => passage.sourceId))],
          insightReportId: report.id,
          methodId: procedure.frameworkId
        };
      } catch (error) {
        return {
          summary: `${procedure.frameworkId} did not run.`,
          findings: error instanceof Error ? error.message : "Method did not run.",
          sourcesUsed: []
        };
      }
    }

    if (procedure.kind === "topology") {
      const topology = runTopologyScan(projectId);
      const findings = [
        "## Structural Gaps",
        topology.structuralTargets.length > 0
          ? topology.structuralTargets.map((target) => `- ${target.labelA} ↔ ${target.labelB}. ${target.rationale}`).join("\n")
          : "No structural gap was computed.",
        "",
        "## Top Bridges",
        topology.bridges.length > 0 ? topology.bridges.map((bridge) => `- ${bridge.label}`).join("\n") : "No bridge was computed.",
        "",
        "## Communities",
        `Community count: ${topology.metrics.communityCount}.`
      ].join("\n");
      return {
        summary: `Topology scan: ${topology.structuralTargets.length} gap target(s).`,
        findings,
        sourcesUsed: []
      };
    }

    if (procedure.kind === "panel") {
      try {
        const panel = await runThinkingPanel({
          projectId,
          prompt: goal,
          methodIds: frameworkIds.slice(0, 6),
          maxPassages: 12
        });
        return {
          summary: `Thinking panel (${panel.shape}, ${panel.status}).`,
          findings: `${formatPanelFindings(panel)}\n\n${FIRST_RUN_CONTRACT}`,
          sourcesUsed: [...new Set(passages.map((passage) => passage.sourceId))],
          methodRunId: panel.methodRunId,
          pipeline: "fixed_script"
        };
      } catch (error) {
        return {
          summary: "Thinking panel did not run.",
          findings: error instanceof Error ? error.message : "Thinking panel did not run.",
          sourcesUsed: []
        };
      }
    }

    const depthMode = typeof budgetJson.depthMode === "string" ? budgetJson.depthMode : "student";
    const passageText = passages.map((p, i) => `[S${i + 1}] ${p.title}: ${p.content.slice(0, 500)}`).join("\n\n");
    const prompt = procedure.kind === "presentation"
      ? buildPresentationPrompt(goal, depthMode, passageText)
      : [
          `AGENT ROLE: ${role.toUpperCase()}`,
          `GOAL: ${goal}`,
          "PROTOCOL: Retrieve passages and name evidence gaps. Do not apply a reasoning framework.",
          scoutContext ? `OBSCURE ACADEMIC DISCOVERY:\n${scoutContext}` : "",
          "",
          "SOURCES:",
          passageText
        ].filter(Boolean).join("\n");

    // The same action approval controls both optional discovery and generation.
    const egress = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      passages.map(p => p.sourceId),
      passages.map(p => p.passageId),
      approximateBytesForPrompt([prompt]),
      control
    );

    const guided = typeof budgetJson.guided === "string" ? budgetJson.guided : "";
    if (isProviderCapabilityEnabled(project.id, "gemini", "generation.gemini.artifact_builder.v1") && canUseProviderEgress(egress, control)) {
       const response = await callGemini(
         prepareTextForEgress(prompt, control),
         { temperature: 0.3 },
         { allowed: true, remoteAllowed: egress.externalAllowed, externalRedaction: control.redaction }
       );
       if (response) {
         return {
           summary: `Completed ${role} stage.`,
           findings: response,
           sourcesUsed: passages.map(p => p.sourceId)
         };
       }
       const localFallbackUnavailable = egress.providerId === "auto" && egress.externalAllowed === false;
       return {
         summary: localFallbackUnavailable
           ? `External egress denied; local fallback unavailable for ${role}.`
           : `No findings generated for ${role}.`,
         findings: [
           localFallbackUnavailable
             ? "Denied for external providers. Local inference returned no findings, so no answer was produced."
             : "No findings generated.",
           FIRST_RUN_CONTRACT,
           guided,
           passages.length
             ? `Retrieved ${passages.length} stored passage(s). Retrieval is not an answer.`
             : "No stored passage was retrieved."
         ].filter(Boolean).join("\n"),
         sourcesUsed: passages.map(p => p.sourceId),
         ...(localFallbackUnavailable ? { egressDenied: true, actualProvider: "local-fallback" } : {}),
         pipeline: "fixed_script"
       };
    }

    return {
      summary: "Provider call denied.",
      findings: [
        "Denied. An unapproved or local-only call did not leave the machine and did not produce a model answer.",
        FIRST_RUN_CONTRACT,
        guided,
        passages.length
          ? `Retrieved ${passages.length} stored passage(s). Retrieval is not an answer.`
          : "No stored passage was retrieved."
      ].filter(Boolean).join("\n"),
      sourcesUsed: passages.map(p => p.sourceId),
      egressDenied: true,
      actualProvider: "local-fallback",
      pipeline: "fixed_script"
    };
  } catch (error) {
    return {
      summary: `Failed ${role} stage.`,
      findings: String(error),
      error: true
    };
  }
}
