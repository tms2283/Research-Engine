import { getAgentRun, updateAgentRun, listAgentRuns } from "./agents";
import { cancelJob, getJob, listJobs, enqueueAcquisitionCapture } from "./jobs";
import { probeAcquisitionBroker } from "./acquisitionBroker";
import { acquisitionRequestSchema } from "./acquisitionBroker";

export type AgentJobKind = "agent_run" | "acquisition_capture" | "background_job";

export interface AgentJobStatus {
  kind: AgentJobKind;
  id: string;
  projectId?: string;
  status: string;
  cancelable: boolean;
  pollPath: string;
  cancelPath?: string;
  detail: Record<string, unknown>;
  updatedAt?: string;
}

/**
 * Uniform job status view for external agents.
 */
export function getAgentJob(kind: string, id: string): AgentJobStatus {
  if (kind === "agent_run") {
    const bundle = getAgentRun(id);
    const status = bundle.run.status;
    return {
      kind: "agent_run",
      id: bundle.run.id,
      projectId: bundle.run.projectId,
      status,
      cancelable: status === "running" || status === "paused",
      pollPath: `/api/agent/jobs/agent_run/${bundle.run.id}`,
      cancelPath: `/api/agent/jobs/agent_run/${bundle.run.id}/cancel`,
      detail: {
        goal: bundle.run.goal,
        autonomyLevel: bundle.run.autonomyLevel,
        stepCount: bundle.steps.length,
        steps: bundle.steps.map((step) => ({
          id: step.id,
          role: step.role,
          status: step.status
        }))
      },
      updatedAt: bundle.run.updatedAt
    };
  }

  if (kind === "acquisition_capture" || kind === "background_job") {
    const job = getJob(id);
    if (!job) throw new Error("Job not found");
    return {
      kind: job.kind === "acquisition_capture" ? "acquisition_capture" : "background_job",
      id: job.id,
      projectId: job.projectId,
      status: job.status,
      cancelable: job.status === "queued",
      pollPath: `/api/agent/jobs/acquisition_capture/${job.id}`,
      cancelPath: job.status === "queued" ? `/api/agent/jobs/acquisition_capture/${job.id}/cancel` : undefined,
      detail: {
        jobKind: job.kind,
        url: job.metadata.url,
        result: job.metadata.result ?? null,
        error: job.error
      },
      updatedAt: job.updatedAt
    };
  }

  throw new Error(`Unknown job kind: ${kind}`);
}

export function cancelAgentJob(kind: string, id: string): AgentJobStatus {
  if (kind === "agent_run") {
    updateAgentRun(id, "stopped");
    return getAgentJob(kind, id);
  }
  if (kind === "acquisition_capture" || kind === "background_job") {
    cancelJob(id);
    return getAgentJob("acquisition_capture", id);
  }
  throw new Error(`Job kind ${kind} is not cancelable`);
}

export function enqueueAcquisitionJob(input: unknown) {
  const parsed = acquisitionRequestSchema.parse(input);
  const job = enqueueAcquisitionCapture(parsed.projectId, {
    url: parsed.url,
    titleHint: parsed.titleHint,
    reason: parsed.reason,
    ingestOnSuccess: parsed.ingestOnSuccess
  });
  return {
    accepted: true as const,
    job: getAgentJob("acquisition_capture", job.id),
    note: "Capture queued. Poll job status; do not assume ingest succeeded until status=completed and detail.result.status is ingested/captured."
  };
}

export async function listProjectAgentJobs(projectId: string) {
  const runs = listAgentRuns(projectId).slice(0, 20).map((run) => getAgentJob("agent_run", run.id));
  const acquisitionJobs = listJobs(projectId, 20)
    .filter((job) => job.kind === "acquisition_capture")
    .map((job) => getAgentJob("acquisition_capture", job.id));
  const acquisition = await probeAcquisitionBroker();
  return {
    jobs: [...runs, ...acquisitionJobs],
    acquisition: {
      kind: "acquisition_health" as const,
      status: acquisition.reachable ? "reachable" : "offline",
      cancelable: false,
      pollPath: "/api/integrations/acquisition/health",
      enqueuePath: "/api/projects/:id/acquisition/jobs",
      detail: {
        message: acquisition.message,
        baseUrl: acquisition.baseUrl,
        note: "Prefer POST /acquisition/jobs for async capture; sync POST /acquisition still available."
      }
    }
  };
}
