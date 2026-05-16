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
import { callGemini } from "./providers";
import { 
  resolveEgressControl, 
  makeEgressDecision, 
  approximateBytesForPrompt, 
  canUseProviderEgress, 
  isProviderCapabilityEnabled,
  redactSensitiveText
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
  const roles: Array<"scout" | "structurer" | "skeptic" | "sanitizer" | "synthesizer"> = [
    "scout", "structurer", "skeptic", "sanitizer", "synthesizer"
  ];

  try {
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

        // Tick delay for state visibility
        await new Promise(resolve => setTimeout(resolve, 0));

        const result = await executeAgentRole(projectId, role, goal);
        
        db.prepare(`
          update agent_steps 
          set status = ?, output_json = ?, completed_at = ?, updated_at = ?
          where id = ?
        `).run(needsApproval ? "waiting_approval" : "completed", json(result), nowIso(), nowIso(), stepId);

        if (needsApproval) {
          updateAgentRun(runId, "paused");
          return; // Stop and wait for user
        }
      } else if (existing.status === "running") {
        const result = await executeAgentRole(projectId, role, goal);
        const needsApproval = autonomy !== "full" && ["scout", "synthesizer"].includes(role);

        db.prepare(`
          update agent_steps 
          set status = ?, output_json = ?, completed_at = ?, updated_at = ?
          where id = ?
        `).run(needsApproval ? "waiting_approval" : "completed", json(result), nowIso(), nowIso(), existing.id);

        if (needsApproval) {
          updateAgentRun(runId, "paused");
          return;
        }
      } else if (existing.status === "waiting_approval") {
        return; // Still waiting
      }
    }

    updateAgentRun(runId, "completed");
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

async function executeAgentRole(projectId: string, role: string, goal: string) {
  try {
    const project = getProject(projectId);
    const passages = await hybridSearch({ projectId, query: goal, limit: 12 });
    
    const rolePrompts: Record<string, string> = {
      scout: "Analyze the sources for any evidence related to the goal. Identify key passages and potential evidence gaps.",
      structurer: "Organize the findings into a logical framework. Define key themes and evidence clusters.",
      skeptic: "Challenge the findings. Identify contradictions, weak evidence, and alternative interpretations.",
      sanitizer: "Ensure all findings are strictly grounded in the sources. Remove any speculative claims.",
      synthesizer: "Draft a comprehensive summary of the grounded research findings, including supporting evidence and confidence levels."
    };

    const prompt = [
      `AGENT ROLE: ${role.toUpperCase()}`,
      `GOAL: ${goal}`,
      `PROTOCOL: ${rolePrompts[role]}`,
      "",
      "SOURCES:",
      passages.map((p, i) => `[S${i+1}] ${p.title}: ${p.content.slice(0, 500)}`).join("\n\n")
    ].join("\n");

    const control = resolveEgressControl(); // Default system control
    const egress = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      passages.map(p => p.sourceId),
      passages.map(p => p.passageId),
      approximateBytesForPrompt([prompt])
    );

    if (isProviderCapabilityEnabled("gemini", "generation.gemini.artifact_builder.v1") && canUseProviderEgress(egress, control)) {
       const response = await callGemini(prompt, { temperature: 0.3 });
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
