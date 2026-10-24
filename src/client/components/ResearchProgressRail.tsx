import { CheckCircle2, Circle, X } from "lucide-react";
import type { ProjectSnapshot } from "../../shared/types";
import type { Surface } from "./Header";

const STORAGE_KEY = "rcc_research_guide_dismissed";
const STORAGE_KEY_PREFIX = "rcc_research_guide_dismissed_";

function storageKey(projectId?: string) {
  return projectId ? `${STORAGE_KEY_PREFIX}${projectId}` : STORAGE_KEY;
}

export interface ResearchGuideStep {
  id: string;
  label: string;
  detail: string;
  surface: Surface;
  done: boolean;
}

function buildSteps(snapshot: ProjectSnapshot | null): ResearchGuideStep[] {
  const sources = snapshot?.sources.length ?? 0;
  const documents = snapshot?.documents.length ?? 0;
  const artifacts = snapshot?.artifacts.length ?? 0;
  const hasAutoReport = (snapshot?.artifacts ?? []).some((a) => a.title.startsWith("Auto Research:"));

  return [
    {
      id: "sources",
      label: "Add sources",
      detail: sources > 0 ? `${sources} source(s) in project` : "Paste a link or choose a file",
      surface: "search",
      done: sources > 0
    },
    {
      id: "read",
      label: "Read & select",
      detail: documents > 0 ? `${documents} document(s) available` : "Open a source in Reader",
      surface: "reader",
      done: documents > 0
    },
    {
      id: "ask",
      label: "Ask grounded questions",
      detail: "Notebook Q&A with citations",
      surface: "notebook",
      done: sources >= 2
    },
    {
      id: "synthesize",
      label: "Synthesize or auto-research",
      detail: hasAutoReport ? "Report generated" : "Insight Lab or Auto Research",
      surface: "auto-research",
      done: hasAutoReport || artifacts > 0
    },
    {
      id: "export",
      label: "Export outputs",
      detail: artifacts > 0 ? `${artifacts} artifact(s)` : "Bundle or Obsidian sync",
      surface: "outputs",
      done: artifacts > 0
    }
  ];
}

export function ResearchProgressRail({
  snapshot,
  onNavigate,
  onDismiss
}: {
  snapshot: ProjectSnapshot | null;
  onNavigate: (surface: Surface) => void;
  onDismiss: () => void;
}) {
  const steps = buildSteps(snapshot);
  const completed = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  if (completed === steps.length) return null;

  return (
    <aside className="research-progress-rail" aria-label="Research progress">
      <div className="research-progress-header">
        <div>
          <strong>Research loop</strong>
          <span>{completed}/{steps.length} complete</span>
        </div>
        <button type="button" className="icon-button" aria-label="Dismiss guide" onClick={onDismiss}>
          <X size={14} />
        </button>
      </div>
      <ol className="research-progress-steps">
        {steps.map((step) => (
          <li key={step.id} className={step.done ? "done" : next?.id === step.id ? "next" : ""}>
            <button type="button" className="research-progress-step" onClick={() => onNavigate(step.surface)}>
              {step.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
              <span>
                <strong>{step.label}</strong>
                <small>{step.detail}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {next && (
        <button type="button" className="primary-button small research-progress-cta" onClick={() => onNavigate(next.surface)}>
          Continue: {next.label}
        </button>
      )}
    </aside>
  );
}

export function isResearchGuideDismissed(projectId?: string): boolean {
  if (projectId && localStorage.getItem(storageKey(projectId)) === "1") return true;
  return localStorage.getItem(STORAGE_KEY) === "1";
}

export function dismissResearchGuide(projectId?: string): void {
  if (projectId) {
    localStorage.setItem(storageKey(projectId), "1");
    return;
  }
  localStorage.setItem(STORAGE_KEY, "1");
}
