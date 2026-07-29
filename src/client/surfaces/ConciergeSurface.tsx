import { FormEvent, useEffect, useRef, useState } from "react";
import { Sparkles, Send } from "lucide-react";
import { EvidenceCard } from "../components/EvidenceCard";
import { useConcierge } from "../hooks/useConcierge";
import type { Surface } from "../components/Header";
import type { SearchResult } from "../../shared/types";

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
  const [frameworkId, setFrameworkId] = useState("dialectical");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [projectId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [transcript.length, busy]);

  async function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    const turn = await submit(text, { frameworkId });
    if (!turn) return;
    if (turn.intent === "navigate" && turn.descend[0]?.surface) {
      onSetSurface(turn.descend[0].surface as Surface);
      onNotice(`Opened ${turn.descend[0].label}`);
      return;
    }
    if (turn.refusal) onNotice("Could not ground an answer — see suggestions on the card");
    else onNotice(`${turn.intent} ready`);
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
    const turn = await submit(`Research ${topic}`, { intentOverride: "research", frameworkId });
    if (turn) onNotice("Escalated to research plan");
  }

  return (
    <div className="concierge-surface">
      <header className="concierge-header">
        <div className="concierge-brand">
          <Sparkles size={22} aria-hidden />
          <div>
            <h1>Concierge</h1>
            <p>Ask, research, compare, or show — answers stay grounded in your library.</p>
          </div>
        </div>
      </header>

      <div className="concierge-transcript" aria-live="polite">
        {transcript.length === 0 && (
          <div className="concierge-empty">
            <p>Start with a question, or try one of these:</p>
            <div className="concierge-examples">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="concierge-example-chip"
                  onClick={() => {
                    setInput(prompt);
                    inputRef.current?.focus();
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
            Classifying intent and gathering grounded evidence…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className="concierge-composer" onSubmit={(event) => void onSubmit(event)}>
        <label className="sr-only" htmlFor="concierge-input">
          Ask the Concierge
        </label>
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
        <div className="concierge-composer-tools">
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
          <button type="submit" className="primary-button" disabled={busy || !input.trim()} aria-label="Submit Concierge request">
            <Send size={16} />
            <span>{busy ? "Working…" : "Ask"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
