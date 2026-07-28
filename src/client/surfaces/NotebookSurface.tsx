import { useState } from "react";
import {
  BookOpen,
  Layers,
  ListChecks,
  MessageCircle,
  Link as LinkIcon,
  Send,
  Sparkles,
  Upload
} from "lucide-react";
import { api } from "../api";
import type { ProjectSnapshot, SearchResult } from "../../shared/types";
import { MarkdownLite } from "../components/MarkdownLite";
import { GroundingPanel } from "../components/GroundingPanel";
import { readFileForIngest } from "../utils/appUtils";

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
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
}

export default function NotebookSurface({
  projectId,
  snapshot,
  sourceIds,
  onToggleSource,
  onIngested,
  onOpenOutputs,
  onGoToSearch,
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
          <div className="eyebrow">Notebook</div>
          <h1>{snapshot?.project.name ?? "Project"}</h1>
          <p>Ask questions across your sources, scope what counts, and track project health.</p>
        </div>
        {onOpenOutputs && hasSources && (
          <button className="primary-button" onClick={onOpenOutputs}>
            View Outputs
          </button>
        )}
      </div>

      {!hasSources && (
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
