import { FileText, RefreshCw, Search } from "lucide-react";
import { api, type DiscoveryResult, type ProjectSnapshot } from "../api";
import { useEffect, useState } from "react";

interface LeftRailProps {
  project: { id: string; name: string } | null;
  snapshot: ProjectSnapshot | null;
  activeDocumentId: string;
  busy: string;
  onRefresh: () => void;
  onDocument: (id: string) => void;
  onIngested: (documentId: string) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

export function LeftRail({
  project,
  snapshot,
  activeDocumentId,
  busy,
  onRefresh,
  onDocument,
  onIngested,
  onNotice,
  onError
}: LeftRailProps) {
  const [search, setSearch] = useState("");
  const [discoveries, setDiscoveries] = useState<DiscoveryResult[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDiscoveries([]);
    setChecked({});
  }, [project?.id]);

  async function discover() {
    if (!project || !search.trim()) return;
    try {
      const result = await api.discoverSources({
        projectId: project.id,
        query: search,
        sourceMode: "all",
        maxResults: 5,
        egress: {
          approved: snapshot?.project.egressMode !== "local_only",
          redaction: "mask_sensitive"
        }
      });
      setDiscoveries(result.results);
      setChecked({});
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function intake() {
    if (!project) return;
    const selected = discoveries.filter((d) => checked[d.title]);
    if (!selected.length) return;
    try {
      for (const item of selected) {
        const result = await api.ingestSource({
          projectId: project.id,
          kind: item.kind,
          uri: item.uri || undefined,
          title: item.title,
          trustLabel: item.trustLabel,
          content: item.content
        });
        if (result.document) {
          onIngested(result.document.id);
        }
      }
      onNotice(`Ingested ${selected.length} source(s)`);
      setDiscoveries((current) => current.filter((d) => !checked[d.title]));
      setChecked({});
      onRefresh();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <aside className="left-rail">
      <div className="rail-section">
        <div className="section-header">
          <h2>Project Sources</h2>
          <button
            className="icon-button"
            onClick={onRefresh}
            disabled={busy !== ""}
            aria-label="Refresh project sources"
            title="Refresh project sources"
          >
            <RefreshCw size={14} className={busy === "refresh" ? "spin" : ""} />
          </button>
        </div>
        <div className="source-list">
          {snapshot?.documents.map((document) => (
            <button 
              key={document.id}
              className={`source-item ${activeDocumentId === document.id ? "active" : ""}`}
              onClick={() => onDocument(document.id)}
            >
              <FileText size={14} />
              <span>{document.title}</span>
            </button>
          ))}
          {snapshot?.documents.length === 0 && <div className="empty-state">No sources yet.</div>}
        </div>
      </div>

      <div className="rail-section discovery">
        <div className="section-header">
          <h2>Quick Discover</h2>
        </div>
        <div className="search-box">
          <input 
            value={search} 
            onChange={(e) => setSearch(e.target.value)} 
            placeholder="Search web..." 
            aria-label="Discover sources"
            onKeyDown={(e) => e.key === "Enter" && void discover()}
          />
          <button onClick={() => void discover()} aria-label="Discover sources"><Search size={14} /></button>
        </div>
        
        {discoveries.length > 0 && (
          <div className="discovery-results mini">
            {discoveries.map((item) => (
              <label key={item.title} className="discovery-item">
                <input 
                  type="checkbox" 
                  checked={!!checked[item.title]} 
                  onChange={(e) => setChecked((c) => ({ ...c, [item.title]: e.target.checked }))} 
                />
                <span>{item.title}</span>
              </label>
            ))}
            <button className="primary-button mini" onClick={() => void intake()}>Ingest Selected</button>
          </div>
        )}
      </div>
    </aside>
  );
}
