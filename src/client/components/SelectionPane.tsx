import { Brain, FileOutput, FileText, GitBranch, Quote, ShieldCheck, SlidersHorizontal, StickyNote, Wand2, Scale } from "lucide-react";
import { type SearchResult } from "../api";
import { ArtifactType, DepthMode, GraphEdge, GraphNode, SelectionRecord } from "../../shared/types";
import { MarkdownLite } from "./MarkdownLite";

const depthModes: Array<{ id: DepthMode; label: string }> = [
  { id: "child", label: "Simple" },
  { id: "student", label: "Study" },
  { id: "practitioner", label: "Applied" },
  { id: "expert", label: "Expert" },
  { id: "socratic", label: "Questions" },
  { id: "analogy", label: "Analogy" },
  { id: "executive", label: "Exec" }
];

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="metric">
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

interface SelectionPaneProps {
  projectId: string;
  selection: SelectionRecord | null;
  depthMode: DepthMode;
  explanation: string;
  related: SearchResult[];
  busy: string;
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  onDepth: (mode: DepthMode) => void | Promise<void>;
  onExplain: () => void | Promise<void>;
  onNote: () => void | Promise<void>;
  onPromoteToEvidence?: () => void | Promise<void>;
  onArtifact: (type: ArtifactType) => void | Promise<void>;
  onGraph: () => void;
}

export function SelectionPane({
  projectId,
  selection,
  depthMode,
  explanation,
  related,
  busy,
  graph,
  onDepth,
  onExplain,
  onNote,
  onPromoteToEvidence,
  onArtifact,
  onGraph
}: SelectionPaneProps) {
  return (
    <aside className="right-rail">
      <section className="rail-section selection-card">
        <div className="section-title"><Brain size={16} /><span>Selection Intelligence</span></div>
        {selection ? (
          <>
            <blockquote>{selection.selectedText}</blockquote>
            <div className="selection-actions">
              <button onClick={() => void onNote()}><StickyNote size={15} /> Note</button>
              {onPromoteToEvidence && (
                <button disabled={!projectId || busy === "evidence"} onClick={() => void onPromoteToEvidence()}>
                  <Scale size={15} /> Promote to Evidence
                </button>
              )}
              <button onClick={onGraph}><GitBranch size={15} /> Graph</button>
              <button disabled={!projectId || busy === "explain"} onClick={() => void onExplain()}><Wand2 size={15} /> Explain</button>
            </div>
          </>
        ) : (
          <div className="quiet-panel">
            <Quote size={20} />
            <p>No active selection.</p>
          </div>
        )}
      </section>

      <section className="rail-section">
        <div className="section-title"><SlidersHorizontal size={16} /><span>Depth Engine</span></div>
        <div className="depth-grid">
          {depthModes.map((mode) => (
            <button key={mode.id} className={depthMode === mode.id ? "active" : ""} disabled={!selection} onClick={() => void onDepth(mode.id)}>
              {mode.label}
            </button>
          ))}
        </div>
        <div className="explanation-box">
          {busy === "explain" ? <p>Thinking through the source trail...</p> : <MarkdownLite content={explanation || "Explanation variants will appear here."} />}
        </div>
      </section>

      <section className="rail-section">
        <div className="section-title"><ShieldCheck size={16} /><span>Trust Panel</span></div>
        <div className="trust-grid">
          <Metric label="Related" value={related.length} />
          <Metric label="Graph" value={graph.nodes.length} />
          <Metric label="Edges" value={graph.edges.length} />
        </div>
        <div className="compact-list">
          {related.slice(0, 4).map((item, index) => (
            <article key={item.passageId} className="mini-item">
              <strong>[S{index + 1}] {item.title}</strong>
              <span>{item.content.slice(0, 190)}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="rail-section">
        <div className="section-title"><FileOutput size={16} /><span>Send To Output</span></div>
        <div className="action-grid">
          {(["summary", "briefing", "faq", "report"] as ArtifactType[]).map((type) => (
            <button key={type} disabled={!projectId} onClick={() => void onArtifact(type)}>
              <FileText size={14} /> {type}
            </button>
          ))}
        </div>
      </section>

    </aside>
  );
}
