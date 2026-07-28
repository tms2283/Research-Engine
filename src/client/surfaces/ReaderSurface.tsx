import { useEffect, useRef, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { api } from "../api";
import type { DocumentPayload, Passage, SearchResult } from "../../shared/types";
import { MarkdownLite } from "../components/MarkdownLite";

interface ReaderSurfaceProps {
  projectId: string;
  documentPayload: DocumentPayload | null;
  focusPassageId?: string | null;
  onFocusPassageHandled?: () => void;
  onCreateSelection?: (passage: Passage, text: string) => void | Promise<void>;
  onAudit?: (sourceId: string) => void;
  onError?: (message: string) => void;
  onGoToSearch?: () => void;
}

export function ReaderSurface({
  projectId,
  documentPayload,
  focusPassageId = null,
  onFocusPassageHandled,
  onCreateSelection,
  onAudit,
  onError,
  onGoToSearch
}: ReaderSurfaceProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [activePassageId, setActivePassageId] = useState<string | null>(null);
  const passageRefs = useRef<Record<string, HTMLElement | null>>({});

  const runSearch = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      const response = await api.search(projectId, query);
      setResults(response.results);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Search failed");
    } finally {
      setBusy(false);
    }
  };

  function handleMouseUp(passage: Passage) {
    const selection = window.getSelection()?.toString().trim();
    if (!selection || selection.length < 3) return;
    setActivePassageId(passage.id);
    void onCreateSelection?.(passage, selection);
  }

  useEffect(() => {
    if (!focusPassageId || !documentPayload) return;
    const target = passageRefs.current[focusPassageId];
    if (!target) return;
    setActivePassageId(focusPassageId);
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    onFocusPassageHandled?.();
  }, [documentPayload, focusPassageId, onFocusPassageHandled]);

  if (!documentPayload) {
    return (
      <div className="reader-surface flex flex-col h-full">
        <div className="surface-toolbar">
          <div>
            <div className="eyebrow">Reader</div>
            <h1>No document open</h1>
            <p>Pick a source from the left sidebar, or search the web to add your first one.</p>
          </div>
          {onGoToSearch && (
            <button className="primary-button" onClick={onGoToSearch}>
              Go to Search
            </button>
          )}
        </div>

        <div className="reader-empty-panel">
          <BookOpen size={40} />
          <p>Select a document from <strong>Project Sources</strong> on the left, or use <strong>Search</strong> to find and ingest new material.</p>
        </div>

        <div className="reader-kb-search">
          <h3>Search what you already have</h3>
          <div className="search-box">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void runSearch()}
              placeholder="Search ingested passages..."
              aria-label="Search project knowledge base"
            />
            <button onClick={() => void runSearch()} disabled={busy}>
              {busy ? "..." : "Search"}
            </button>
          </div>
          {results.length > 0 && (
            <div className="kb-results">
              {results.map((result) => (
                <article key={result.passageId} className="kb-result-card">
                  <strong>{result.title}</strong>
                  <MarkdownLite content={result.content.slice(0, 280)} />
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const { document, source, passages } = documentPayload;

  return (
    <div className="reader-surface flex flex-col h-full">
      <div className="surface-toolbar">
        <div>
          <div className="eyebrow">Reader</div>
          <h1>{document.title}</h1>
          <p>
            {source?.trustLabel?.replace(/_/g, " ") ?? "Source"}
            {passages.length > 0 ? ` · ${passages.length} passages` : ""}
          </p>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void runSearch()}
            placeholder="Find in project..."
            aria-label="Search project knowledge base"
          />
          <button onClick={() => void runSearch()} disabled={busy}>
            {busy ? "..." : "Find"}
          </button>
        </div>
      </div>

      {results.length > 0 && (
        <div className="result-strip">
          {results.map((result) => (
            <button key={result.passageId} type="button" onClick={() => onAudit?.(result.sourceId)}>
              <span>{result.title}: {result.content.slice(0, 80)}…</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <article className="reader-document">
          {passages.length > 0 ? (
            passages.map((passage) => (
              <section
                key={passage.id}
                ref={(element) => {
                  passageRefs.current[passage.id] = element;
                }}
                id={`passage-${passage.id}`}
                className={`passage ${activePassageId === passage.id ? "active" : ""}`}
                onMouseUp={() => handleMouseUp(passage)}
              >
                {passage.heading && <h3>{passage.heading}</h3>}
                <div className="passage-meta">
                  <span>Passage {passage.ordinal + 1}</span>
                  <button type="button" onClick={() => onAudit?.(passage.sourceId)}>
                    Source info
                  </button>
                </div>
                <MarkdownLite content={passage.content} />
              </section>
            ))
          ) : (
            <p className="empty-state">No readable passages yet. Try refreshing the source from Settings.</p>
          )}
        </article>
      </div>

      <p className="reader-hint">Tip: highlight any passage to capture a selection and get an AI explanation in the right panel.</p>
    </div>
  );
}
