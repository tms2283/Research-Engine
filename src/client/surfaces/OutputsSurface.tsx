import { Download, ExternalLink, FileOutput, GitBranch, GitCompare, RefreshCw, Share2 } from "lucide-react";
import { api, type Artifact, type ArtifactVersion } from "../api";
import { ArtifactType, EgressControl, SelectionRecord } from "../../shared/types";
import { useApp } from "../contexts/AppContext";
import { useEffect, useMemo, useState } from "react";
import { MarkdownLite } from "../components/MarkdownLite";
import { CitationMarkdown } from "../components/CitationMarkdown";
import { buildCitationIndex, extractCitationContext } from "../utils/citationIndex";
import { diffLines, downloadBlob, safeDownloadName } from "../utils/appUtils";

interface ArtifactTemplate {
  id: string;
  version: string;
  type: ArtifactType;
  label: string;
  description: string;
  defaultInstructions: string;
}

interface OutputsSurfaceProps {
  projectId: string;
  activeSelection: SelectionRecord | null;
  artifacts: Artifact[];
  selectedArtifact: Artifact | null;
  sources?: Array<{ id: string; title: string }>;
  documents?: Array<{ id: string; sourceId: string; title: string }>;
  resolveEgress: (action: string) => Promise<EgressControl>;
  onGenerated: () => void | Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  onOpenSource?: (sourceId: string, passageId?: string) => void;
  onGoToInsights?: (prompt: string) => void;
  onGoToCanvas?: (reportId: string) => void;
}

export function OutputsSurface({
  projectId,
  activeSelection,
  artifacts = [],
  selectedArtifact,
  sources = [],
  documents = [],
  resolveEgress,
  onGenerated,
  onError,
  onNotice,
  onOpenSource,
  onGoToInsights,
  onGoToCanvas
}: OutputsSurfaceProps) {
  const { setBusy } = useApp();
  const [localSelectedArtifact, setLocalSelectedArtifact] = useState<Artifact | null>(selectedArtifact);
  const [versions, setVersions] = useState<ArtifactVersion[]>([]);
  const [activeVersion, setActiveVersion] = useState<ArtifactVersion | null>(null);
  const [templates, setTemplates] = useState<ArtifactTemplate[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [compareVersionId, setCompareVersionId] = useState<string>("");

  useEffect(() => {
    setLocalSelectedArtifact(selectedArtifact);
  }, [selectedArtifact]);

  useEffect(() => {
    const artifactId = sessionStorage.getItem("outputsArtifactId");
    if (!artifactId) return;
    sessionStorage.removeItem("outputsArtifactId");
    const match = artifacts.find((artifact) => artifact.id === artifactId);
    if (match) setLocalSelectedArtifact(match);
  }, [artifacts]);

  useEffect(() => {
    void api.listArtifactTemplates()
      .then((res) => setTemplates(res.templates ?? []))
      .catch(() => onError("Could not load artifact templates"));
  }, [onError]);

  useEffect(() => {
    async function loadVersions() {
      if (!localSelectedArtifact) return;
      try {
        const data = await api.getArtifactVersions(localSelectedArtifact.id);
        const nextVersions = data.versions ?? [];
        setVersions(nextVersions);
        setActiveVersion(nextVersions[0] || null);
        setCompareVersionId(nextVersions[1]?.id || "");
      } catch {
        onError("Failed to load artifact versions");
      }
    }
    void loadVersions();
  }, [localSelectedArtifact, onError]);

  async function generateFromTemplate(template: ArtifactTemplate) {
    setBusy("generating");
    try {
      const egress = await resolveEgress(`Generate ${template.type}`);
      await api.generateArtifact({
        projectId,
        type: template.type,
        templateId: template.id,
        instructions: template.defaultInstructions,
        selectionId: activeSelection?.id,
        egress
      });
      onNotice(`${template.label} generated`);
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function regenerate() {
    if (!localSelectedArtifact) return;
    setBusy("regenerating");
    try {
      await api.regenerateArtifact(projectId, localSelectedArtifact.id);
      onNotice("Artifact regenerated");
      await onGenerated();
      const data = await api.getArtifactVersions(localSelectedArtifact.id);
      const nextVersions = data.versions ?? [];
      setVersions(nextVersions);
      setActiveVersion(nextVersions[0] || null);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : "Regeneration failed — add sources or try again");
    } finally {
      setBusy("");
    }
  }

  async function promoteVersion(versionId: string) {
    if (!localSelectedArtifact) return;
    try {
      await api.promoteArtifactVersion(projectId, localSelectedArtifact.id, versionId);
      onNotice("Version promoted to current");
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : "Could not promote version");
    }
  }

  async function exportProject() {
    try {
      const bundle = await api.exportProject(projectId);
      downloadBlob(
        new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }),
        safeDownloadName(bundle.project.name, "json")
      );
      onNotice("Project bundle exported");
    } catch {
      onError("Failed to export project");
    }
  }

  async function exportObsidian() {
    try {
      const vault = await api.exportObsidianVault(projectId);
      downloadBlob(
        new Blob([JSON.stringify(vault, null, 2)], { type: "application/json" }),
        safeDownloadName(projectId || "research", "json")
      );
      onNotice("Obsidian vault JSON exported");
    } catch {
      onError("Failed to export Obsidian vault");
    }
  }

  const compareVersion = versions.find((version) => version.id === compareVersionId) || null;
  const trustSummary = (localSelectedArtifact?.trustSummaryJson ?? {}) as Record<string, unknown>;
  const qualityWarnings = Array.isArray(trustSummary.warnings) ? trustSummary.warnings as string[] : [];
  const metadata = (localSelectedArtifact?.metadataJson ?? {}) as Record<string, unknown>;

  const citationIndex = useMemo(
    () => buildCitationIndex((activeVersion?.sourceCoverageJson ?? {}) as Record<string, unknown>),
    [activeVersion]
  );

  const hasInlineCitations = useMemo(
    () => Boolean(activeVersion?.content && /\[S\d+\]/.test(activeVersion.content)),
    [activeVersion?.content]
  );

  const sourceTrailIds = useMemo(() => {
    const fromVersion = activeVersion?.sourceCoverageJson?.sourceIds;
    const ids = Array.isArray(fromVersion) ? fromVersion.filter((item): item is string => typeof item === "string") : [];
    return [...new Set(ids)];
  }, [activeVersion]);

  const insightReportId = typeof metadata.insightReportId === "string" ? metadata.insightReportId : null;
  const insightPrompt = typeof metadata.topic === "string"
    ? metadata.topic
    : typeof metadata.goal === "string"
      ? metadata.goal
      : localSelectedArtifact?.title || "";

  function sourceTitle(sourceId: string) {
    return sources.find((source) => source.id === sourceId)?.title || sourceId;
  }

  function openSourceInReader(sourceId: string, passageId?: string) {
    if (!onOpenSource) return;
    const document = documents.find((doc) => doc.sourceId === sourceId);
    if (!document) {
      onError("No ingested document for this source — ingest from Search first.");
      return;
    }
    onOpenSource(sourceId, passageId);
  }

  async function handleCitationClick(index: number) {
    if (!activeVersion || !onOpenSource) return;

    const ref = citationIndex.get(index);
    if (ref?.sourceId && ref.documentId) {
      openSourceInReader(ref.sourceId, ref.passageId);
      onNotice(`Opened citation [S${index}] in Reader`);
      return;
    }

    if (ref?.passageId) {
      try {
        const { passage } = await api.getPassage(ref.passageId);
        openSourceInReader(passage.sourceId, passage.id);
        onNotice(`Opened citation [S${index}] in Reader`);
        return;
      } catch {
        // Fall through to hybrid search.
      }
    }

    try {
      const query = extractCitationContext(activeVersion.content, index);
      const response = await api.search(projectId, query, 5);
      const hit = response.results[0];
      if (hit) {
        openSourceInReader(hit.sourceId, hit.passageId);
        onNotice(`Opened best match for [S${index}] in Reader`);
        return;
      }
    } catch {
      // handled below
    }

    onError(`Could not locate passage for citation [S${index}] — try a Source trail chip or ingest more evidence.`);
  }

  return (
    <div className="outputs-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Research Synthesis</span>
          <h1>Artifacts & Exports</h1>
        </div>
        <div className="toolbar-actions">
          <button type="button" onClick={() => void exportProject()}><Download size={16} /> Export Bundle</button>
          <button type="button" onClick={() => void exportObsidian()}><Share2 size={16} /> Obsidian Sync</button>
        </div>
      </div>

      <div className="outputs-layout">
        <aside className="artifact-sidebar">
          <div className="section-header">
            <h2>Artifact History</h2>
          </div>
          <div className="artifact-list">
            {artifacts.map((artifact) => (
              <button
                key={artifact.id}
                type="button"
                className={`artifact-item ${localSelectedArtifact?.id === artifact.id ? "active" : ""}`}
                onClick={() => setLocalSelectedArtifact(artifact)}
              >
                <strong>{artifact.title}</strong>
                <span>{artifact.type} - v{artifact.currentVersion}</span>
              </button>
            ))}
            {artifacts.length === 0 && <div className="empty-state">No artifacts generated yet.</div>}
          </div>

          <div className="section-header">
            <h2>Templates</h2>
          </div>
          <div className="generator-grid template-grid">
            {templates.map((template) => (
              <button key={template.id} type="button" title={template.description} onClick={() => void generateFromTemplate(template)}>
                <FileOutput size={14} /> {template.label}
              </button>
            ))}
          </div>
        </aside>

        <main className="artifact-viewer">
          {activeVersion ? (
            <article className="artifact-content">
              <header className="artifact-header">
                <div>
                  <h2>{localSelectedArtifact?.title}</h2>
                  <div className="version-picker">
                    {versions.map((version) => (
                      <button
                        key={version.id}
                        type="button"
                        className={activeVersion.id === version.id ? "active" : ""}
                        onClick={() => setActiveVersion(version)}
                      >
                        v{version.versionNumber}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="artifact-header-actions">
                  <button type="button" className="secondary-button mini" onClick={() => setCompareMode((v) => !v)}>
                    <GitCompare size={14} />
                    {compareMode ? "Hide compare" : "Compare"}
                  </button>
                  <button type="button" className="secondary-button mini" onClick={() => void regenerate()} disabled={!localSelectedArtifact}>
                    <RefreshCw size={14} />
                    Regenerate
                  </button>
                  <button
                    type="button"
                    className="secondary-button mini"
                    onClick={() => void promoteVersion(activeVersion.id)}
                    title="Make this version the current artifact"
                  >
                    Promote
                  </button>
                  <button type="button" className="primary-button mini" onClick={() => {
                    const name = safeDownloadName(localSelectedArtifact?.title || "artifact", "md");
                    downloadBlob(new Blob([activeVersion.content], { type: "text/markdown" }), name);
                  }}>Download .md</button>
                </div>
              </header>

              {qualityWarnings.length > 0 && (
                <div className="artifact-quality-gate warn">
                  <strong>Quality gate warnings</strong>
                  <ul>
                    {qualityWarnings.map((warning) => <li key={warning}>{warning.replace(/_/g, " ")}</li>)}
                  </ul>
                  {typeof trustSummary.groundingScore === "number" && (
                    <span>Grounding score: {Math.round(Number(trustSummary.groundingScore) * 100)}%</span>
                  )}
                </div>
              )}

              {(sourceTrailIds.length > 0 || insightReportId) && (
                <section className="artifact-source-trail">
                  <strong>Source trail & follow-ups</strong>
                  {sourceTrailIds.length > 0 && (
                    <div className="source-trail-chips">
                      {sourceTrailIds.map((sourceId) => (
                        <button
                          key={sourceId}
                          type="button"
                          className="secondary-button small"
                          disabled={!onOpenSource}
                          onClick={() => openSourceInReader(sourceId)}
                        >
                          <ExternalLink size={12} /> {sourceTitle(sourceId).slice(0, 48)}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="artifact-workflow-ctas">
                    {onGoToInsights && insightPrompt && (
                      <button type="button" className="secondary-button small" onClick={() => onGoToInsights(insightPrompt)}>
                        Open Insight Lab
                      </button>
                    )}
                    {onGoToCanvas && insightReportId && (
                      <button type="button" className="secondary-button small" onClick={() => onGoToCanvas(insightReportId)}>
                        View on Canvas
                      </button>
                    )}
                  </div>
                </section>
              )}

              {compareMode && versions.length > 1 ? (
                <div className="artifact-compare">
                  <label>
                    Compare with
                    <select value={compareVersionId} onChange={(e) => setCompareVersionId(e.target.value)}>
                      {versions.filter((version) => version.id !== activeVersion.id).map((version) => (
                        <option key={version.id} value={version.id}>v{version.versionNumber}</option>
                      ))}
                    </select>
                  </label>
                  <div className="diff-view">
                    {compareVersion && diffLines(compareVersion.content, activeVersion.content).map((row, index) => (
                      <div key={index} className={`diff-line ${row.type}`}>{row.line || " "}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="markdown-body">
                  {hasInlineCitations && onOpenSource ? (
                    <CitationMarkdown content={activeVersion.content} onCitationClick={(index) => void handleCitationClick(index)} />
                  ) : (
                    <MarkdownLite content={activeVersion.content} />
                  )}
                </div>
              )}
            </article>
          ) : (
            <div className="empty-state">Select an artifact to view or generate from a template.</div>
          )}
        </main>
      </div>
    </div>
  );
}
