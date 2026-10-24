import { FormEvent, useEffect, useRef, useState } from "react";
import { Sparkles, Send } from "lucide-react";
import { EvidenceCard } from "../components/EvidenceCard";
import { useConcierge } from "../hooks/useConcierge";
import { api } from "../api";
import type { Surface } from "../components/Header";
import type { DepthMode, SearchResult } from "../../shared/types";
import { DEPTH_MODES } from "../../shared/depthModes";

const EXAMPLE_PROMPTS = [
  "Tell me about the strongest claims in this project",
  "Compare the main hypotheses and where they conflict",
  "Research gaps I should close next",
  "Show me the graph"
];

interface ConciergeSurfaceProps {
  projectId: string;
  resolveEgress: (action: string) => Promise<{ approved: boolean; redaction: "none" | "mask_sensitive" }>;
  onSetSurface: (surface: Surface) => void;
  onOpenCitation?: (related: SearchResult[], citationIndex: number) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}

export function ConciergeSurface({
  projectId,
  resolveEgress,
  onSetSurface,
  onOpenCitation,
  onError,
  onNotice
}: ConciergeSurfaceProps) {
  const { transcript, busy, submit } = useConcierge({ projectId, resolveEgress, onError });
  const [input, setInput] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [frameworkId, setFrameworkId] = useState("dialectical");
  const [depthMode, setDepthMode] = useState<DepthMode>("student");
  const [researchLines, setResearchLines] = useState<Array<{ id: string; title: string; status: string; epistemicObjectId?: string | null }>>([]);
  const [researchLineId, setResearchLineId] = useState("");
  const [claims, setClaims] = useState<Array<{ id: string; title: string; status: string; rung: string }>>([]);
  const [epistemicObjectId, setEpistemicObjectId] = useState("");
  const [mintTitle, setMintTitle] = useState("");
  const [mintThesis, setMintThesis] = useState("");
  const [mintRunId, setMintRunId] = useState("");
  const [mintFalsifier, setMintFalsifier] = useState("");
  const [mintRefusal, setMintRefusal] = useState("");
  const [claimQueue, setClaimQueue] = useState<Array<{ id: string; title: string; reasons: string[] }>>([]);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!projectId) return;
    void Promise.all([
      api.listResearchLines(projectId),
      api.listEpistemicObjects(projectId)
    ])
      .then(([linesResult, eoResult]) => {
        setResearchLines(linesResult.lines);
        setClaims(eoResult.objects.map((eo) => ({
          id: eo.id,
          title: eo.title,
          status: eo.status,
          rung: eo.rung
        })));
        const storedLine = sessionStorage.getItem(`activeResearchLine:${projectId}`) || "";
        const validLine = linesResult.lines.some((line) => line.id === storedLine);
        const nextLine = validLine ? storedLine : (linesResult.lines.find((line) => line.status === "active")?.id || "");
        setResearchLineId(nextLine);
        const storedClaim = sessionStorage.getItem(`activeClaim:${projectId}`) || "";
        const validClaim = eoResult.objects.some((eo) => eo.id === storedClaim);
        const boundClaim = nextLine
          ? linesResult.lines.find((line) => line.id === nextLine)?.epistemicObjectId
          : null;
        setEpistemicObjectId(validClaim ? storedClaim : (boundClaim || ""));
      })
      .catch(() => {
        setResearchLines([]);
        setClaims([]);
      });
  }, [projectId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [transcript.length, busy]);

  useEffect(() => {
    setDraftReady(false);
    setInput(sessionStorage.getItem(`conciergeDraft:${projectId}`) || "");
    setDraftReady(true);
  }, [projectId]);

  useEffect(() => {
    if (!draftReady || !projectId) return;
    const key = `conciergeDraft:${projectId}`;
    if (input.trim()) sessionStorage.setItem(key, input);
    else sessionStorage.removeItem(key);
  }, [draftReady, input, projectId]);

  async function ask(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    setInput("");
    const turn = await submit(text, {
      frameworkId,
      depthMode,
      researchLineId: researchLineId || undefined,
      epistemicObjectId: epistemicObjectId || undefined,
      pinRelated: true
    });
    if (!turn) return;
    if (turn.intent === "navigate" && turn.descend[0]?.surface) {
      onSetSurface(turn.descend[0].surface as Surface);
      onNotice(`Opened ${turn.descend[0].label}`);
      return;
    }
    if (turn.refusal) onNotice("Could not ground an answer — see suggestions on the card");
    else if (turn.lineDelta) onNotice(`${turn.intent} ready · line +${turn.lineDelta.pinsAdded} pins`);
    else onNotice(`${turn.intent} ready`);
  }

  function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    void ask(input);
  }

  function handleDescend(surface: string, scope?: Record<string, unknown>) {
    if (scope?.topic && typeof scope.topic === "string") {
      sessionStorage.setItem("autoResearchPrefillTopic", scope.topic);
      sessionStorage.setItem("insightPrefillPrompt", scope.topic);
    }
    if (scope?.insightReportId && typeof scope.insightReportId === "string") {
      sessionStorage.setItem("insightReportId", scope.insightReportId);
    }
    if (scope?.query && typeof scope.query === "string") {
      sessionStorage.setItem("searchPrefillQuery", scope.query);
    }
    onSetSurface(surface as Surface);
  }

  async function handleEscalate(topic: string) {
    const turn = await submit(`Research ${topic}`, {
      intentOverride: "research",
      frameworkId,
      depthMode,
      researchLineId: researchLineId || undefined
    });
    if (turn) onNotice("Escalated to research plan");
  }

  return (
    <div className="concierge-surface">
      <header className="concierge-header">
        <div className="concierge-brand">
          <Sparkles size={22} aria-hidden />
          <div>
            <h1>Concierge</h1>
            <p>Ask, research, compare, or show. Questions check current web sources and your project library; private passages stay under project egress controls.</p>
          </div>
        </div>
      </header>

      <div className="concierge-transcript" aria-live="polite">
        {transcript.length === 0 && (
          <div className="concierge-empty">
            <p>Try one of these, or write your own below.</p>
            <div className="concierge-examples">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="concierge-example-chip"
                  disabled={busy}
                  onClick={() => {
                    void ask(prompt);
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {transcript.map(({ turn }) => (
          <EvidenceCard
            key={turn.id}
            turn={turn}
            onDescend={handleDescend}
            onEscalate={handleEscalate}
            onCitationClick={(index) => {
              if (turn.related?.length) onOpenCitation?.(turn.related, index);
            }}
          />
        ))}

        {busy && (
          <div className="concierge-loading" role="status">
            Searching current public sources and checking your project library…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className="concierge-composer" onSubmit={(event) => void onSubmit(event)}>
        <label className="sr-only" htmlFor="concierge-input">
          Ask the Concierge
        </label>
        <div className="concierge-ask-row">
          <textarea
            id="concierge-input"
            ref={inputRef}
            value={input}
            rows={2}
            placeholder="Ask, research, compare, or show…"
            disabled={busy}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void onSubmit();
              }
            }}
          />
          <button type="submit" className="primary-button" disabled={busy || !input.trim()} aria-label="Submit Concierge request">
            <Send size={16} />
            <span>{busy ? "Working…" : "Ask"}</span>
          </button>
        </div>
        <details className="concierge-tune">
          <summary>Tune this question</summary>
          <div className="concierge-composer-tools">
            <label>
              Research line
              <select
                value={researchLineId}
                onChange={(event) => {
                  const next = event.target.value;
                  setResearchLineId(next);
                  if (projectId) sessionStorage.setItem(`activeResearchLine:${projectId}`, next);
                  const bound = researchLines.find((line) => line.id === next)?.epistemicObjectId;
                  if (bound) {
                    setEpistemicObjectId(bound);
                    if (projectId) sessionStorage.setItem(`activeClaim:${projectId}`, bound);
                  }
                }}
                aria-label="Active research line for Concierge"
              >
                <option value="">None (no attach)</option>
                {researchLines.map((line) => (
                  <option key={line.id} value={line.id}>{line.title}</option>
                ))}
              </select>
            </label>
            <label>
              Work on Claim
              <select
                value={epistemicObjectId}
                onChange={(event) => {
                  const next = event.target.value;
                  setEpistemicObjectId(next);
                  if (projectId) sessionStorage.setItem(`activeClaim:${projectId}`, next);
                }}
                aria-label="Active Claim for Concierge"
              >
                <option value="">None</option>
                {claims.map((claim) => (
                  <option key={claim.id} value={claim.id}>{claim.title} ({claim.rung})</option>
                ))}
              </select>
            </label>
            <div className="concierge-depth-row" role="group" aria-label="Explanation depth">
              <span className="concierge-tool-label">Depth</span>
              <div className="depth-grid concierge-depth-grid">
                {DEPTH_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={depthMode === mode.id ? "active" : ""}
                    disabled={busy}
                    onClick={() => setDepthMode(mode.id)}
                    aria-pressed={depthMode === mode.id}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            <label>
              Compare framework
              <select
                value={frameworkId}
                onChange={(event) => setFrameworkId(event.target.value)}
                aria-label="Synthesis framework for compare"
              >
                <option value="dialectical">Dialectical (default)</option>
                <option value="red_team">Red team</option>
                <option value="steel_man">Steel man</option>
                <option value="first_principles">First principles</option>
              </select>
            </label>
          </div>
        </details>
      <details className="claim-week">
        <summary>Claim week</summary>
        <p className="chat-hint">A method run with passage pins and a falsifier can mint. An unpinned thesis is refused.</p>
        <label>
          Title
          <input value={mintTitle} onChange={(event) => setMintTitle(event.target.value)} aria-label="Claim title" />
        </label>
        <label>
          Thesis
          <input value={mintThesis} onChange={(event) => setMintThesis(event.target.value)} aria-label="Claim thesis" />
        </label>
        <label>
          Method run
          <input value={mintRunId} onChange={(event) => setMintRunId(event.target.value)} aria-label="Method run id" />
        </label>
        <label>
          Falsifier
          <input value={mintFalsifier} onChange={(event) => setMintFalsifier(event.target.value)} aria-label="Falsifier" />
        </label>
        <div className="toolbar-actions inline-toolbar">
          <button
            type="button"
            className="secondary-button"
            aria-label="Mint claim"
            disabled={busy}
            onClick={() => {
              void api.mintClaim({
                projectId,
                title: mintTitle.trim() || "Untitled claim",
                thesisText: mintThesis.trim() || mintTitle.trim() || "Untitled thesis",
                methodRunId: mintRunId.trim() || undefined,
                falsifiers: mintFalsifier.trim() ? [mintFalsifier.trim()] : []
              }).then(async (result) => {
                setMintRefusal(result.minted ? "" : (result.refusal || "Mint refused."));
                if (result.minted && result.object) {
                  setEpistemicObjectId(result.object.id);
                  sessionStorage.setItem(`activeClaim:${projectId}`, result.object.id);
                  const listed = await api.listEpistemicObjects(projectId);
                  setClaims(listed.objects.map((eo) => ({ id: eo.id, title: eo.title, status: eo.status, rung: eo.rung })));
                  onNotice(`Claim minted at ${result.object.rung}`);
                } else {
                  onNotice(result.refusal || "Mint refused.");
                }
              }).catch((caught) => {
                const message = caught instanceof Error ? caught.message : "Mint refused.";
                setMintRefusal(message);
                onError(message);
              });
            }}
          >
            Mint claim
          </button>
          <button
            type="button"
            className="secondary-button"
            aria-label="Verification queue"
            onClick={() => {
              void api.listClaimQueue(projectId)
                .then((result) => setClaimQueue(result.rows))
                .catch((caught) => onError(caught instanceof Error ? caught.message : "Could not load the queue"));
            }}
          >
            Verification queue
          </button>
        </div>
        {mintRefusal && <p className="chat-hint" role="status">{mintRefusal}</p>}
        {claimQueue.length > 0 && (
          <ul className="compact-list">
            {claimQueue.map((row) => (
              <li key={row.id}>{row.title}: {row.reasons.join(", ")}</li>
            ))}
          </ul>
        )}
      </details>
      </form>
    </div>
  );
}
