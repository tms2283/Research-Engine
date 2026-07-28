import { getDb, json, nowIso, parseJson } from "../db/index";
import { createAgentRunSchema } from "../../shared/contracts";
import { AgentStep, AutonomyLevel, EgressControl, SearchResult, AgentRunBundle } from "../../shared/types";
import {
  id,
  rowAgentRun,
  rowAgentStep,
  Row
} from "./common";
import { recordActivity } from "./activity";
import { getProject } from "./projects";
import { hybridSearch } from "./retrieval";
import { runInsightSynthesis, selectDiversePassages, selectDiversePassagesAcrossProjects, type InsightMode } from "./insightEngine";
import { createAutoResearchReportArtifact } from "./autoResearchReport";
import { createAgentRunReportArtifact } from "./agentRunReport";
import { clearAgentRunStream, publishAgentRunEvent } from "./autoResearchStream";
import type { AutoResearchCoverageDetail, AutoResearchOutlineNode } from "../../shared/types";
import { callGemini } from "./providers";
import { resolveFrameworkDirectives } from "./synthesisFrameworks";
import { discoverObscureAcademic } from "./academicObscure";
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

export async function createAgentRun(input: unknown) {
  const parsed = createAgentRunSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const runId = id("run");

  db.prepare(`
    insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, parsed.projectId, parsed.goal, parsed.autonomyLevel, "running", json(parsed.budgetJson), timestamp, timestamp);

  // Insert the first step as 'running' immediately so getAgentRun returns it
  db.prepare(`
    insert into agent_steps (id, run_id, role, status, input_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(id("step"), runId, "scout", "running", json({ goal: parsed.goal }), timestamp, timestamp);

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
        `).run(stepId, runId, role, "running", json({ goal }), timestamp, timestamp);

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
  const advanced = (budgetJson.advanced ?? {}) as { coverageThreshold?: number };
  const threshold = typeof advanced.coverageThreshold === "number" ? advanced.coverageThreshold : 0.7;
  const coverageDetails = (budgetJson.coverageDetails ?? {}) as Record<string, AutoResearchCoverageDetail>;
  const topic = String(budgetJson.topic || goal.replace(/^Auto research run:\s*/i, "").split(".")[0] || "topic");
  const nodeResults: Array<Record<string, unknown>> = [];
  const db = getDb();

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

  await createAutoResearchReportArtifact(projectId, runId, topic, outline, nodeResults);
  updateAgentRun(runId, "completed");
  publishAgentRunEvent(runId, "run_complete", { runId, nodeCount: outline.length });
  clearAgentRunStream(runId);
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
    
    const rolePrompts: Record<string, string> = {
      scout: "Analyze the sources for any evidence related to the goal. Identify key passages and potential evidence gaps. Prioritize obscure or cross-domain material when present.",
      structurer: "Organize the findings into a logical framework. Define key themes and evidence clusters.",
      skeptic: "Challenge the findings. Identify contradictions, weak evidence, and alternative interpretations.",
      synthesizer: "Draft a comprehensive summary of the grounded research findings, including supporting evidence and confidence levels.",
      explainer: "Develop multiple explanation variants for different depth levels (e.g. child, expert).",
      visualizer: "Propose visual specifications (diagrams, maps, matrices) that would best support the findings."
    };

    const synthesizerFrameworks = role === "synthesizer"
      ? resolveFrameworkDirectives(frameworkIds)
      : [];

    if (role === "synthesizer" && synthesizerFrameworks.length > 0) {
      const mode: InsightMode = frameworkIds.includes("breakthrough_lens")
        ? "breakthrough"
        : frameworkIds.includes("serendipity_scan")
          ? "serendipity"
          : "standard";
      try {
        const report = await runInsightSynthesis({
          projectId,
          prompt: goal,
          mode,
          frameworkIds,
          maxPassages: 16
        });
        return {
          summary: `Insight Lab synthesis (${mode}, grounding ${Math.round(report.groundingScore * 100)}%).`,
          findings: report.synthesisMarkdown,
          sourcesUsed: [...new Set(report.passages.map((passage) => passage.sourceId))],
          insightReportId: report.id
        };
      } catch {
        // Fall through to inline Gemini synthesizer when Insight Lab cannot run.
      }
    }

    const prompt = [
      `AGENT ROLE: ${role.toUpperCase()}`,
      `GOAL: ${goal}`,
      `PROTOCOL: ${rolePrompts[role]}`,
      role === "synthesizer" && synthesizerFrameworks.length
        ? `THINKING FRAMEWORKS:\n${synthesizerFrameworks.map((framework) => `### ${framework.name}\n${framework.promptDirective}`).join("\n\n")}`
        : "",
      scoutContext ? `OBSCURE ACADEMIC DISCOVERY:\n${scoutContext}` : "",
      "",
      "SOURCES:",
      passages.map((p, i) => `[S${i+1}] ${p.title}: ${p.content.slice(0, 500)}`).join("\n\n")
    ].filter(Boolean).join("\n");

    // The same action approval controls both optional discovery and generation.
    const egress = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      passages.map(p => p.sourceId),
      passages.map(p => p.passageId),
      approximateBytesForPrompt([prompt])
    );

    if (isProviderCapabilityEnabled(project.id, "gemini", "generation.gemini.artifact_builder.v1") && canUseProviderEgress(egress, control)) {
       const response = await callGemini(
         prepareTextForEgress(prompt, control),
         { temperature: 0.3 },
         { allowed: true }
       );
       return { 
         summary: `Completed ${role} stage.`,
         findings: response || "No findings generated.",
         sourcesUsed: passages.map(p => p.sourceId)
       };
    }

    return {
      summary: `Completed ${role} stage (Local Deterministic).`,
      findings: `Local fallback findings for ${role} regarding "${goal}".`,
      sourcesUsed: passages.map(p => p.sourceId)
    };
  } catch (error) {
    return {
      summary: `Failed ${role} stage.`,
      findings: String(error),
      error: true
    };
  }
}
