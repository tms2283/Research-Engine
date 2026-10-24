import { Surface } from "./Header";
import { ReaderSurface } from "../surfaces/ReaderSurface";
import NotebookSurface from "../surfaces/NotebookSurface";
import SearchSurface from "../surfaces/SearchSurface";
import { GraphSurface } from "../surfaces/GraphSurface";
import { OutputsSurface } from "../surfaces/OutputsSurface";
import { AgentsSurface } from "../surfaces/AgentsSurface";
import { AutoResearchSurface } from "../surfaces/AutoResearchSurface";
import { EvidenceSurface } from "../surfaces/EvidenceSurface";
import { LearningSurface } from "../surfaces/LearningSurface";
import { CanvasSurface } from "../surfaces/CanvasSurface";
import { InsightSurface } from "../surfaces/InsightSurface";
import { SettingsSurface } from "../surfaces/SettingsSurface";
import { ConciergeSurface } from "../surfaces/ConciergeSurface";
import type { GraphQueryPayload } from "../api";
import type { GraphQueryState } from "../hooks/useGraph";
import { resolveDocumentIdFromGraphNode } from "../utils/graphNavigation";
import { GraphNode, Project, ProjectSnapshot, DocumentPayload, SelectionRecord, SearchResult, Artifact, Passage, GraphEdge } from "../../shared/types";

interface SurfaceContainerProps {
  surface: Surface;
  projectId: string;
  project: Project | null;
  projects?: Project[];
  snapshot: ProjectSnapshot | null;
  documentPayload: DocumentPayload | null;
  focusPassageId?: string | null;
  onFocusPassageHandled?: () => void;
  activeSelection: SelectionRecord | null;
  selectedArtifact: Artifact | null;
  graph: GraphQueryPayload;
  graphQuery: GraphQueryState;
  graphBusy?: boolean;
  graphSelectedNode: GraphNode | null;
  graphSelectedEdge: GraphEdge | null;
  onGraphRefresh: (overrides?: Partial<GraphQueryState>) => void | Promise<void>;
  onGraphFocus: (node: GraphNode) => void | Promise<void>;
  onGraphClearFocus: () => void | Promise<void>;
  onGraphQueryChange: (patch: Partial<GraphQueryState>) => void;
  onGraphSelectNode: (node: GraphNode | null) => void;
  onGraphSelectEdge: (edge: GraphEdge | null) => void;
  onGraphCreateEdge: (sourceId: string, targetId: string, kind: string) => Promise<void>;
  onGraphDeleteEdge: (edgeId: string) => Promise<void>;
  onGraphDeleteNode: (nodeId: string) => Promise<void>;
  related: SearchResult[];
  sourceIds: string[];
  busy: string;
  onIngested: (documentId: string) => Promise<void>;
  onRefreshProject: () => Promise<void>;
  onGenerated: () => void;
  onLoadGraph: (refId?: string) => Promise<void>;
  onSetSurface: (surface: Surface) => void;
  onSetActiveDocumentId: (id: string) => void;
  onSetFocusPassageId?: (passageId: string | null) => void;
  onCreateSelectionAndExplain: (passage: Passage, text: string) => Promise<void>;
  onUpdateActiveProject: (payload: any) => Promise<any>;
  onDeleteActiveProject: () => Promise<any>;
  onImportProjectBundle: (bundle: any) => Promise<any>;
  resolveActionEgress: (action: string) => Promise<any>;
  onAudit: (sourceId: string) => void;
  onToggleSource?: (sourceId: string) => void;
  setError: (message: string) => void;
  setMessage: (message: string) => void;
}

export function SurfaceContainer(props: SurfaceContainerProps) {
  const {
    surface,
    projectId,
    project,
    projects = [],
    snapshot,
    documentPayload,
    focusPassageId = null,
    onFocusPassageHandled,
    activeSelection,
    selectedArtifact,
    graph,
    graphQuery,
    graphBusy,
    graphSelectedNode,
    graphSelectedEdge,
    onGraphRefresh,
    onGraphFocus,
    onGraphClearFocus,
    onGraphQueryChange,
    onGraphSelectNode,
    onGraphSelectEdge,
    onGraphCreateEdge,
    onGraphDeleteEdge,
    onGraphDeleteNode,
    related,
    sourceIds,
    busy,
    onIngested,
    onRefreshProject,
    onGenerated,
    onLoadGraph,
    onSetSurface,
    onSetActiveDocumentId,
    onSetFocusPassageId,
    onCreateSelectionAndExplain,
    onUpdateActiveProject,
    onDeleteActiveProject,
    onImportProjectBundle,
    resolveActionEgress,
    onAudit,
    onToggleSource,
    setError,
    setMessage
  } = props;

  function openGraphNodeInReader(node: GraphNode) {
    const documentId = resolveDocumentIdFromGraphNode(node, snapshot);
    if (!documentId) {
      setError("No ingested document linked to this graph node — ingest the source first.");
      return;
    }
    onSetActiveDocumentId(documentId);
    onSetSurface("reader");
    setMessage(`Opened ${node.label} in Reader`);
  }

  function openCanvasWithReport(reportId: string) {
    sessionStorage.setItem("serendipityReportId", reportId);
    window.history.replaceState(null, "", `#canvas?reportId=${encodeURIComponent(reportId)}`);
    onSetSurface("canvas");
    setMessage("Canvas opened with serendipity bridges from your research run.");
  }

  function openOutputsWithArtifact(artifactId?: string) {
    if (artifactId) sessionStorage.setItem("outputsArtifactId", artifactId);
    onSetSurface("outputs");
    setMessage(artifactId ? "Opened agent report in Outputs" : "Outputs opened");
  }

  return (
    <div className="surface-container">
      {surface === "concierge" && (
        <ConciergeSurface
          projectId={projectId}
          resolveEgress={resolveActionEgress}
          onSetSurface={onSetSurface}
          onOpenCitation={(related, citationIndex) => {
            const hit = related[citationIndex - 1];
            if (!hit) {
              setError("Citation target not found in retrieved passages.");
              return;
            }
            const document = snapshot?.documents.find((doc) => doc.sourceId === hit.sourceId);
            if (!document) {
              setError("No ingested document for this citation — ingest the source first.");
              return;
            }
            onSetFocusPassageId?.(hit.passageId);
            onSetActiveDocumentId(document.id);
            onSetSurface("reader");
            setMessage(`Opened [S${citationIndex}] in Reader`);
          }}
          onError={setError}
          onNotice={setMessage}
        />
      )}

      {surface === "reader" && (
        <ReaderSurface
          projectId={projectId}
          documentPayload={documentPayload}
          focusPassageId={focusPassageId}
          onFocusPassageHandled={onFocusPassageHandled}
          onCreateSelection={onCreateSelectionAndExplain}
          onAudit={onAudit}
          onError={setError}
          onGoToSearch={() => onSetSurface("search")}
        />
      )}

      {surface === "search" && (
        <SearchSurface
          projectId={projectId}
          snapshot={snapshot}
          sourceIds={sourceIds}
          onToggleSource={onToggleSource}
          onIngested={onIngested}
          onGenerated={async () => {
            await onRefreshProject();
            setMessage("Search output generated");
          }}
          onChanged={onRefreshProject}
          onOpenOutputs={openOutputsWithArtifact}
          onError={setError}
          onNotice={setMessage}
          onOpenSettings={() => onSetSurface("settings")}
        />
      )}

      {surface === "notebook" && (
        <NotebookSurface
          projectId={projectId}
          snapshot={snapshot}
          sourceIds={sourceIds}
          onToggleSource={onToggleSource}
          onIngested={onIngested}
          onGoToSearch={() => onSetSurface("search")}
          onOpenDocument={async (documentId) => {
            await onIngested(documentId);
            onSetSurface("reader");
          }}
          onGenerated={async () => {
            await onRefreshProject();
            setMessage("Notebook Studio output generated");
          }}
          onChanged={onRefreshProject}
          onOpenOutputs={openOutputsWithArtifact}
          onError={setError}
          onNotice={setMessage}
        />
      )}

      {surface === "insights" && (
        <InsightSurface
          projectId={projectId}
          snapshot={snapshot}
          sourceIds={sourceIds}
          projects={projects}
          onGoToSearch={() => onSetSurface("search")}
          onGoToCanvas={(reportId) => {
            if (reportId) {
              sessionStorage.setItem("serendipityReportId", reportId);
              window.history.replaceState(null, "", `#canvas?reportId=${encodeURIComponent(reportId)}`);
            }
            onSetSurface("canvas");
          }}
          onGoToGraph={() => onSetSurface("graph")}
          onGoToOutputs={() => onSetSurface("outputs")}
          resolveEgress={resolveActionEgress}
          onError={setError}
          onNotice={setMessage}
        />
      )}

      {surface === "graph" && (
        <GraphSurface
          projectId={projectId}
          projects={projects}
          graph={graph}
          snapshot={snapshot}
          query={graphQuery}
          busy={graphBusy}
          selectedNode={graphSelectedNode}
          selectedEdge={graphSelectedEdge}
          onRefresh={onGraphRefresh}
          onFocus={onGraphFocus}
          onClearFocus={onGraphClearFocus}
          onQueryChange={onGraphQueryChange}
          onSelectNode={onGraphSelectNode}
          onSelectEdge={onGraphSelectEdge}
          onCreateEdge={onGraphCreateEdge}
          onDeleteEdge={onGraphDeleteEdge}
          onDeleteNode={onGraphDeleteNode}
          onNotice={setMessage}
          onOpenInReader={openGraphNodeInReader}
          onNavigate={(surface) => onSetSurface(surface)}
        />
      )}

      {surface === "outputs" && (
        <OutputsSurface
          projectId={projectId}
          activeSelection={activeSelection}
          artifacts={snapshot?.artifacts ?? []}
          selectedArtifact={selectedArtifact}
          sources={snapshot?.sources ?? []}
          documents={snapshot?.documents ?? []}
          resolveEgress={resolveActionEgress}
          onGenerated={async () => {
            await onRefreshProject();
            setMessage("Artifact drafted");
          }}
          onError={setError}
          onNotice={setMessage}
          onOpenSource={(sourceId, passageId) => {
            const document = snapshot?.documents.find((doc) => doc.sourceId === sourceId);
            if (!document) {
              setError("No ingested document for this source — ingest from Search first.");
              return;
            }
            onSetFocusPassageId?.(passageId ?? null);
            onSetActiveDocumentId(document.id);
            onSetSurface("reader");
            setMessage(passageId ? "Opened cited passage in Reader" : "Opened cited source in Reader");
          }}
          onGoToInsights={(prompt) => {
            sessionStorage.setItem("insightPrefillPrompt", prompt);
            onSetSurface("insights");
            setMessage("Insight Lab opened from artifact trail");
          }}
          onGoToCanvas={(reportId) => openCanvasWithReport(reportId)}
        />
      )}

      {surface === "auto-research" && (
        <AutoResearchSurface
          project={project}
          runs={snapshot?.agentRuns ?? []}
          artifacts={snapshot?.artifacts ?? []}
          onChanged={onRefreshProject}
          onError={setError}
          onOpenOutputs={openOutputsWithArtifact}
          onOpenEvidence={() => onSetSurface("evidence")}
          onOpenInsights={(topic) => {
            sessionStorage.setItem("insightPrefillPrompt", topic);
            onSetSurface("insights");
            setMessage("Insight Lab opened with your research topic — run synthesis when ready.");
          }}
          onOpenCanvas={(reportId) => openCanvasWithReport(reportId)}
        />
      )}

      {surface === "agents" && (
        <AgentsSurface
          project={project}
          runs={snapshot?.agentRuns ?? []}
          artifacts={snapshot?.artifacts ?? []}
          onChanged={onRefreshProject}
          onError={setError}
          onNotice={setMessage}
          onOpenOutputs={openOutputsWithArtifact}
          onOpenInsights={(topic) => {
            sessionStorage.setItem("insightPrefillPrompt", topic);
            onSetSurface("insights");
            setMessage("Insight Lab opened with your agent goal.");
          }}
          onOpenCanvas={(reportId) => openCanvasWithReport(reportId)}
        />
      )}

      {surface === "evidence" && (
        <EvidenceSurface
          projectId={projectId}
          snapshot={snapshot}
          related={related}
          resolveEgress={resolveActionEgress}
          onGenerated={async () => {
            await onRefreshProject();
            onSetSurface("outputs");
            setMessage("Evidence artifact created");
          }}
          onChanged={onRefreshProject}
          onOpenOutputs={openOutputsWithArtifact}
          onError={setError}
        />
      )}

      {surface === "learning" && (
        <LearningSurface
          projectId={projectId}
          snapshot={snapshot}
          activeSelection={activeSelection}
          resolveEgress={resolveActionEgress}
          onGenerated={onRefreshProject}
          onGoToOutputs={() => onSetSurface("outputs")}
          onError={setError}
          onNotice={setMessage}
        />
      )}

      {surface === "canvas" && (
        <CanvasSurface
          snapshot={snapshot}
          activeSelection={activeSelection}
          onError={setError}
          onOpenSource={(sourceId, passageId) => {
            const document = snapshot?.documents.find((doc) => doc.sourceId === sourceId);
            if (!document) {
              setError("No ingested document for this source — ingest it from Search first.");
              return;
            }
            onSetFocusPassageId?.(passageId ?? null);
            onSetActiveDocumentId(document.id);
            onSetSurface("reader");
            setMessage(passageId ? "Opened passage in Reader" : "Opened source in Reader");
          }}
        />
      )}

      {surface === "settings" && (
        <SettingsSurface
          project={project}
          onUpdate={onUpdateActiveProject}
          onDelete={onDeleteActiveProject}
          onImport={onImportProjectBundle}
          onError={setError}
          onNotice={setMessage}
        />
      )}
    </div>
  );
}
