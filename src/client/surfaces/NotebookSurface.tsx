import { useMemo, useState } from "react";
import {
  BookOpen,
  Inbox,
  Layers,
  ListChecks,
  MessageCircle,
  Link as LinkIcon,
  Send,
  Sparkles,
  Upload
} from "lucide-react";
import { api } from "../api";
import type { NoteRecord, ProjectSnapshot, SearchResult } from "../../shared/types";
import { MarkdownLite } from "../components/MarkdownLite";
import { GroundingPanel } from "../components/GroundingPanel";
import { readFileForIngest } from "../utils/appUtils";
import { isPopInboxProject } from "../utils/projectLabels";

interface NotebookSurfaceProps {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  sourceIds: string[];
  onToggleSource?: (id: string) => void;
  onIngested?: (documentId: string) => void | Promise<void>;
  onGenerated?: () => void | Promise<void>;
  onChanged?: () => void | Promise<void>;
  onOpenOutputs?: () => void;
  onGoToSearch?: () => void;
  onOpenDocument?: (documentId: string) => void | Promise<void>;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
}

function isPopNote(note: NoteRecord): boolean {
  return note.metadataJson?.pop === true || String(note.title || "").startsWith("Explain:")
    || String(note.title || "").startsWith("Extract:") || String(note.title || "").startsWith("Note:");
}

function popVerbLabel(note: NoteRecord): string {
  const verb = String(note.metadataJson?.popVerb || "");
  if (verb === "extract") return "Extract";
  if (verb === "explain") return "Explain";
  if (verb === "save" || verb === "note") return "Save";
  if (note.title.startsWith("Explain:")) return "Explain";
  if (note.title.startsWith("Extract:")) return "Extract";
  return "Capture";
}

export default function NotebookSurface({
  projectId,
  snapshot,
  sourceIds,
  onToggleSource,
  onIngested,
  onOpenOutputs,
  onGoToSearch,
  onOpenDocument,
  onError,
  onNotice
}: NotebookSurfaceProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [grounding, setGrounding] = useState<{ score?: number; citationCount?: number; warnings?: string[] } | null>(null);
  const [relatedPassages, setRelatedPassages] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const [sourceWindow, setSourceWindow] = useState(80);

  const sources = snapshot?.sources ?? [];
  const visibleSources = sources.slice(0, sourceWindow);
  const scopedCount = sourceIds.length;
  const hasSources = sources.length > 0;
  const isInbox = isPopInboxProject(snapshot?.project);
  const recentCaptures = useMemo(() => {
    const notes = snapshot?.notes ?? [];
    const popNotes = notes.filter(isPopNote);
    const list = isInbox || popNotes.length > 0 ? (popNotes.length > 0 ? popNotes : notes) : [];
    return [...list]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 12);
  }, [snapshot?.notes, isInbox]);

  async function askProject() {
    if (!question.trim()) return;
    if (!hasSources) {
      onError?.("Add at least one source before asking questions. Use Search or Quick Add URL.");
      return;
    }
    setBusy(true);
    try {
      const result = await api.chatSources({
        projectId,
        question: question.trim(),
        sourceIds: scopedCount > 0 ? sourceIds : undefined
      });
      setAnswer(result.answer);
      setRelatedPassages(result.related ?? []);
      setGrounding({
        score: result.grounding?.score,
        citationCount: result.grounding?.citations?.length ?? result.grounding?.totalCitations ?? 0,
        warnings: result.grounding?.warnings ?? []
      });
      onNotice?.("Answer ready");
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not get an answer");
    } finally {
      setBusy(false);
    }
  }

  async function ingestUrl() {
    const url = quickUrl.trim();
    if (!url) return;
    setBusy(true);
    try {
      const res = await api.ingestSource({
        projectId,
        kind: "web",
        title: url,
        uri: url,
        trustLabel: "web_secondary"
      });
      if (onIngested) await onIngested(res.document.id);
      setQuickUrl("");
      onNotice?.("Source added from URL");
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not ingest URL");
    } finally {
      setBusy(false);
    }
  }

  async function ingestFile(file: File) {
    setBusy(true);
    try {
      const { kind, content } = await readFileForIngest(file);
      const res = await api.ingestSource({
        projectId,
        kind,
        title: file.name,
        content,
        trustLabel: "user_note",
        metadata: kind === "image" ? { deferOcr: true } : undefined
      });
      if (onIngested) await onIngested(res.document.id);
      onNotice?.(`Added "${file.name}"`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not ingest file");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notebook-surface flex flex-col h-full">
      <div className="surface-toolbar">
        <div>
          <div className="eyebrow">{isInbox ? "POP capture inbox" : "Notebook"}</div>
          <h1>{snapshot?.project.name ?? "Project"}</h1>
          <p>
            {isInbox
              ? "OS-wide and in-page captures from POP land here as sources and notes."
              : "Ask questions across your sources, scope what counts, and track project health."}
          </p>
        </div>
        {onOpenOutputs && hasSources && (
          <button className="primary-button" onClick={onOpenOutputs}>
            View Outputs
          </button>
        )}
      </div>

      {isInbox && (
        <div className="getting-started-banner compact pop-inbox-banner">
          <Inbox size={20} />
          <div>
            <strong>POP Inbox</strong>
            <p className="chat-hint" style={{ margin: "0.35rem 0 0" }}>
              Save with <kbd>Ctrl+Shift+S</kbd>, extract with <kbd>Ctrl+Shift+X</kbd>, accept Explain with the POP tray host.
              Open a capture below to read it in Reader.
            </p>
          </div>
        </div>
      )}

      {!hasSources && !isInbox && (
        <div className="getting-started-banner">
          <Sparkles size={20} />
          <div>
            <strong>Get started in three steps</strong>
            <ol>
              <li>Open <button type="button" className="link-button" onClick={onGoToSearch}>Search</button> and find sources on your topic</li>
              <li>Click <strong>Ingest</strong> on a result — or paste a URL below</li>
              <li>Come back here and ask your first research question</li>
            </ol>
          </div>
        </div>
      )}

      <div className="notebook-grid">
        {(isInbox || recentCaptures.length > 0) && (
          <section className="rail-section pop-captures-panel">
            <div className="section-title">
              <Inbox size={16} />
              <span>Recent captures</span>
            </div>
            {recentCaptures.length === 0 ? (
              <p className="empty-state">No captures yet — use POP Save/Extract/Explain Accept.</p>
            ) : (
              <div className="compact-list pop-capture-list">
                {recentCaptures.map((note) => {
                  const documentId = typeof note.metadataJson?.documentId === "string"
                    ? note.metadataJson.documentId
                    : null;
                  const snippet = (note.content || note.body || "").replace(/\s+/g, " ").slice(0, 140);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      className="pop-capture-item"
                      onClick={() => {
                        if (documentId && onOpenDocument) void onOpenDocument(documentId);
                        else onNotice?.(note.title);
                      }}
                    >
                      <span className="pop-capture-verb">{popVerbLabel(note)}</span>
                      <strong>{note.title}</strong>
                      <span className="pop-capture-meta">{new Date(note.createdAt).toLocaleString()}</span>
                      {snippet ? <p>{snippet}{snippet.length >= 140 ? "…" : ""}</p> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="rail-section notebook-chat">
          <div className="section-title">
            <MessageCircle size={16} />
            <span>Ask your sources</span>
          </div>
          <p className="chat-hint">
            {scopedCount > 0
              ? `Answering from ${scopedCount} selected source${scopedCount === 1 ? "" : "s"}.`
              : "All project sources will be used."}
          </p>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What does the evidence say about…?"
            rows={3}
            aria-label="Research question"
          />
          <button
            className="primary-button"
            onClick={() => void askProject()}
            disabled={busy || !question.trim()}
          >
            <Send size={16} />
            {busy ? "Thinking…" : "Ask"}
          </button>
          {answer && (
            <div className="chat-answer">
              {grounding && (
                <GroundingPanel
                  compact
                  score={grounding.score ?? 0}
                  totalCitations={grounding.citationCount}
                  warnings={grounding.warnings}
                  passageCount={relatedPassages.length}
                />
              )}
              <MarkdownLite content={answer} />
              {relatedPassages.length > 0 && (
                <div className="related-passages">
                  <strong>Evidence used</strong>
                  <ul>
                    {relatedPassages.slice(0, 5).map((passage, index) => (
                      <li key={passage.passageId ?? index}>
                        <span className="related-passage-title">{passage.title}</span>
                        <p>{passage.content.slice(0, 180)}{passage.content.length > 180 ? "…" : ""}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="rail-section">
          <div className="section-title">
            <LinkIcon size={16} />
            <span>Quick Add URL</span>
          </div>
          <p className="chat-hint">Paste any article or PDF link to add it directly.</p>
          <div className="quick-url-row">
            <input
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="https://..."
              onKeyDown={(e) => e.key === "Enter" && void ingestUrl()}
              aria-label="URL to ingest"
            />
            <button onClick={() => void ingestUrl()} disabled={busy || !quickUrl.trim()}>
              Add
            </button>
          </div>
        </section>

        <section className="rail-section">
          <div className="section-title">
            <Upload size={16} />
            <span>Upload file</span>
          </div>
          <p className="chat-hint">PDF, DOCX, EPUB, CSV, transcripts, images (OCR), or plain text.</p>
          <label className="file-upload-button">
            <Upload size={14} />
            Choose file
            <input
              type="file"
              accept=".pdf,.docx,.epub,.csv,.tsv,.xlsx,.txt,.md,.vtt,.srt,.png,.jpg,.jpeg,.gif,.webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void ingestFile(file);
                e.target.value = "";
              }}
              disabled={busy}
            />
          </label>
        </section>

        <section className="rail-section">
          <div className="section-title">
            <BookOpen size={16} />
            <span>Source scope</span>
          </div>
          {sources.length === 0 ? (
            <p className="empty-state">No sources yet.</p>
          ) : (
            <div className="source-scope-list">
              {visibleSources.map((source) => {
                const selected = sourceIds.includes(source.id);
                return (
                  <label key={source.id} className={`source-scope-item ${selected ? "active" : ""}`}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggleSource?.(source.id)}
                    />
                    <span>{source.title}</span>
                  </label>
                );
              })}
              {sources.length > visibleSources.length ? (
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setSourceWindow((current) => current + 80)}
                >
                  Show more ({sources.length - visibleSources.length} remaining)
                </button>
              ) : null}
            </div>
          )}
        </section>

        <section className="rail-section">
          <div className="section-title">
            <Layers size={16} />
            <span>Project stats</span>
          </div>
          <div className="stats-grid">
            <div className="stat-cell">
              <small>Sources</small>
              <strong>{sources.length}</strong>
            </div>
            <div className="stat-cell">
              <small>Documents</small>
              <strong>{snapshot?.documents.length ?? 0}</strong>
            </div>
            <div className="stat-cell">
              <small>Artifacts</small>
              <strong>{snapshot?.artifacts.length ?? 0}</strong>
            </div>
            <div className="stat-cell">
              <small>Claims</small>
              <strong>{snapshot?.claims.length ?? 0}</strong>
            </div>
          </div>
        </section>

        <section className="rail-section">
          <div className="section-title">
            <ListChecks size={16} />
            <span>Recent tasks</span>
          </div>
          {snapshot?.tasks && snapshot.tasks.length > 0 ? (
            <div className="compact-list">
              {snapshot.tasks.slice(0, 5).map((task) => (
                <div key={task.id} className="mini-item">
                  <strong>{task.title}</strong>
                  <span>{new Date(task.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-state">No tasks yet — they appear when agents or monitors run.</p>
          )}
        </section>
      </div>
    </div>
  );
}
