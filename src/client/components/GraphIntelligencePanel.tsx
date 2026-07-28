import { useEffect, useRef, useState } from "react";
import { Bot, GitCompare, Orbit, Sparkles, TestTube2 } from "lucide-react";
import { api } from "../api";
import type { Project } from "../../shared/types";
import type { GraphQueryState } from "../hooks/useGraph";
import { formatProjectLabel } from "../utils/projectLabels";

interface GraphIntelligencePanelProps {
  projectId: string;
  projects: Project[];
  query: GraphQueryState;
  constellationBridgeCount?: number;
  linkSourceId: string | null;
  selectedEdgeId?: string;
  onQueryChange: (patch: Partial<GraphQueryState>) => void;
  onRefresh: (overrides?: Partial<GraphQueryState>) => void | Promise<void>;
  onNotice: (message: string) => void;
}

export function GraphIntelligencePanel({
  projectId,
  projects,
  query,
  constellationBridgeCount = 0,
  linkSourceId,
  selectedEdgeId,
  onQueryChange,
  onRefresh,
  onNotice
}: GraphIntelligencePanelProps) {
  const [snapshots, setSnapshots] = useState<Array<{ id: string; label: string; createdAt: string; nodeCount: number }>>([]);
  const [baselineId, setBaselineId] = useState("");
  const [diffSummary, setDiffSummary] = useState<string | null>(null);
  const [isomorphismMatches, setIsomorphismMatches] = useState<Array<{ pattern: string; rationale: string; confidence: number }>>([]);
  const [workspaceHints, setWorkspaceHints] = useState<string[]>([]);
  const [whatIfTarget, setWhatIfTarget] = useState("");
  const [whatIfResult, setWhatIfResult] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [constellationSuggestions, setConstellationSuggestions] = useState<Array<{ projectId: string; name: string; bridgeCount: number; reason?: string }>>([]);
  const firstPartnerRef = useRef<HTMLInputElement | null>(null);

  const otherProjects = projects.filter((project) => project.id !== projectId);
  const inConstellation = query.viewMode === "constellation";
  const linkedPartnerCount = query.constellationProjectIds?.length ?? 0;
  const showLinkCta = inConstellation && constellationBridgeCount === 0 && linkedPartnerCount === 0 && otherProjects.length > 0;

  useEffect(() => {
    if (showLinkCta) {
      firstPartnerRef.current?.focus();
    }
  }, [showLinkCta]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("constellationSuggest");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { projectId?: string; suggestions?: Array<{ projectId: string; name: string; bridgeCount: number; reason?: string }> };
      if (parsed.projectId === projectId && Array.isArray(parsed.suggestions)) {
        setConstellationSuggestions(parsed.suggestions);
      }
    } catch {
      // ignore corrupt storage
    }
  }, [projectId]);

  useEffect(() => {
    void api.listGraphSnapshots(projectId).then((result) => setSnapshots(result.snapshots)).catch(() => setSnapshots([]));
    void api.getGraphAgentWorkspace(projectId).then((result) => setWorkspaceHints(result.workspaceHints as string[])).catch(() => setWorkspaceHints([]));
  }, [projectId, diffSummary]);

  async function runDiff() {
    setBusy("diff");
    try {
      const result = await api.diffProjectGraph(projectId, baselineId || undefined);
      setDiffSummary(`+${result.summary.nodesAdded} nodes, -${result.summary.nodesRemoved} removed · +${result.summary.edgesAdded} edges, -${result.summary.edgesRemoved} removed`);
      onNotice(`Epistemic diff vs ${result.baseline}`);
    } finally {
      setBusy("");
    }
  }

  async function runIsomorphismScout() {
    setBusy("iso");
    try {
      const ids = [projectId, ...(query.constellationProjectIds || [])];
      const result = await api.scoutGraphIsomorphisms(ids);
      setIsomorphismMatches(result.matches.slice(0, 5));
      onNotice(`Scanned ${result.scannedProjects} projects — ${result.matches.length} pattern matches`);
    } finally {
      setBusy("");
    }
  }

  async function runWhatIf() {
    if (!linkSourceId || !whatIfTarget.trim()) return;
    setBusy("whatif");
    try {
      const targetNode = await resolveTargetNodeId(whatIfTarget.trim());
      if (!targetNode) {
        setWhatIfResult("Target node not found — use a visible node label or id.");
        return;
      }
      const result = await api.validateWhatIfEdge({
        projectId,
        sourceNodeId: linkSourceId,
        targetNodeId: targetNode,
        kind: "related",
        hypothesis: whatIfTarget
      });
      setWhatIfResult(result.validation.recommendation);
      await onRefresh();
    } catch (caught) {
      setWhatIfResult(caught instanceof Error ? caught.message : "What-if validation failed");
    } finally {
      setBusy("");
    }
  }

  async function confirmWhatIf() {
    if (!selectedEdgeId) return;
    setBusy("confirm");
    try {
      await api.confirmWhatIfEdge(projectId, selectedEdgeId);
      setWhatIfResult("Tentative edge confirmed as manual link.");
      await onRefresh();
    } finally {
      setBusy("");
    }
  }

  async function resolveTargetNodeId(labelOrId: string) {
    const graph = await api.graph(projectId, { sync: false, limit: 240 });
    const exact = graph.nodes.find((node) => node.id === labelOrId || node.label === labelOrId);
    return exact?.id;
  }

  function toggleConstellationProject(id: string) {
    const current = query.constellationProjectIds || [];
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, 4);
    onQueryChange({ constellationProjectIds: next, viewMode: "constellation" });
    void onRefresh({ constellationProjectIds: next, viewMode: "constellation" });
  }

  const constellationLabel = query.viewMode === "constellation" && query.constellationProjectIds?.length
    ? `${query.constellationProjectIds.length + 1} projects`
    : null;

  return (
    <section className="graph-intelligence-panel">
      <h3><Sparkles size={14} /> Graph intelligence</h3>

      <div className="intel-block">
        <h4><Orbit size={13} /> Cross-project constellation</h4>
        {constellationSuggestions.length > 0 && (
          <div className="constellation-suggest-list">
            <p className="chat-hint">Suggested from project setup:</p>
            {constellationSuggestions.map((suggestion) => (
              <div key={suggestion.projectId} className="constellation-suggest-item">
                <span>
                  <strong>{suggestion.name}</strong>
                  {suggestion.bridgeCount > 0 ? ` · ${suggestion.bridgeCount} bridges` : suggestion.reason ? ` · ${suggestion.reason}` : ""}
                </span>
                <button
                  type="button"
                  className="secondary-button small"
                  onClick={() => toggleConstellationProject(suggestion.projectId)}
                >
                  Add to view
                </button>
              </div>
            ))}
            <button
              type="button"
              className="icon-text-button"
              onClick={() => {
                sessionStorage.removeItem("constellationSuggest");
                setConstellationSuggestions([]);
              }}
            >
              Dismiss suggestions
            </button>
          </div>
        )}
        {otherProjects.length === 0 ? (
          <p className="chat-hint">Create more projects to enable constellation view.</p>
        ) : (
          <>
            {constellationLabel && <p className="intel-result">Viewing {constellationLabel} — switch Graph view to Constellation.</p>}
            {showLinkCta && (
              <p className="constellation-link-cta" id="constellation-link-hint">
                Check a project below to link cross-project bridges.
              </p>
            )}
            {otherProjects.slice(0, 6).map((project, index) => (
            <label key={project.id} className="filter-check">
              <input
                type="checkbox"
                ref={index === 0 ? firstPartnerRef : undefined}
                checked={(query.constellationProjectIds || []).includes(project.id)}
                onChange={() => toggleConstellationProject(project.id)}
                aria-describedby={showLinkCta ? "constellation-link-hint" : undefined}
              />
              {formatProjectLabel(project)}
            </label>
          ))}
          </>
        )}
      </div>

      <div className="intel-block">
        <h4><GitCompare size={13} /> Epistemic diff</h4>
        <select value={baselineId} onChange={(e) => setBaselineId(e.target.value)}>
          <option value="">Compare vs empty baseline</option>
          {snapshots.map((snap) => (
            <option key={snap.id} value={snap.id}>{snap.label} ({snap.nodeCount} nodes)</option>
          ))}
        </select>
        <button type="button" className="secondary-button small" disabled={busy === "diff"} onClick={() => void runDiff()}>
          Run diff
        </button>
        {diffSummary && <p className="intel-result">{diffSummary}</p>}
      </div>

      <div className="intel-block">
        <h4><Sparkles size={13} /> Isomorphism scout</h4>
        <button type="button" className="secondary-button small" disabled={busy === "iso"} onClick={() => void runIsomorphismScout()}>
          Scan cross-project patterns
        </button>
        <ul className="intel-list">
          {isomorphismMatches.map((match) => (
            <li key={match.pattern}>
              <strong>{Math.round(match.confidence * 100)}%</strong> {match.rationale}
            </li>
          ))}
        </ul>
      </div>

      <div className="intel-block">
        <h4><TestTube2 size={13} /> What-if edge</h4>
        <p className="chat-hint">Select source in link mode, then validate a hypothetical bridge with retrieval.</p>
        <input
          placeholder="Target label or hypothesis…"
          value={whatIfTarget}
          onChange={(e) => setWhatIfTarget(e.target.value)}
        />
        <button type="button" className="secondary-button small" disabled={!linkSourceId || busy === "whatif"} onClick={() => void runWhatIf()}>
          Validate what-if
        </button>
        {selectedEdgeId && (
          <button type="button" className="secondary-button small" disabled={busy === "confirm"} onClick={() => void confirmWhatIf()}>
            Confirm tentative edge
          </button>
        )}
        {whatIfResult && <p className="intel-result">{whatIfResult}</p>}
      </div>

      <div className="intel-block">
        <h4><Bot size={13} /> Graph focus hints</h4>
        <ul className="intel-list">
          {workspaceHints.length ? workspaceHints.map((hint) => <li key={hint}>{hint}</li>) : (
            <li className="chat-hint">No agent hints yet — run agents after building graph tension.</li>
          )}
        </ul>
      </div>
    </section>
  );
}
