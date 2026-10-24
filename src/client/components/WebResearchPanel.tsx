import { ExternalLink, Globe2 } from "lucide-react";
import type { ConciergeWebResearch } from "../../shared/types";
import { CitationMarkdown } from "./CitationMarkdown";

function safeWebUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function WebResearchPanel({ research }: { research: ConciergeWebResearch | null | undefined }) {
  if (!research) return null;
  return (
    <section className="evidence-web-research" aria-label="Current public web research">
      <header className="evidence-web-header">
        <strong><Globe2 size={15} /> Current web check</strong>
        <span className={`evidence-web-status evidence-web-status-${research.status}`}>
          {research.status === "sources_found" ? `${research.results.length} sources found` :
            research.status === "unavailable" ? "Search unavailable" : "No online results"}
        </span>
      </header>
      {research.querySubmitted && <p className="evidence-web-query">Searched: {research.querySubmitted}</p>}

      {research.synthesis && (
        <div className="evidence-web-synthesis">
          <strong>Web summary from search snippets</strong>
          <CitationMarkdown content={research.synthesis.text} />
          <small>
            Model: {research.synthesis.model || research.synthesis.provider}. Search snippets are preliminary evidence; open the sources below to verify details.
          </small>
        </div>
      )}

      {research.localComparison && (
        <div className="evidence-local-web-comparison">
          <strong>On-device comparison with your project</strong>
          {research.localComparison.model && <small>Local model: {research.localComparison.model}</small>}
          {research.localComparison.text && <p>{research.localComparison.text}</p>}
          <small>This is an AI comparison proposal. Review the cited project passages and open web sources before relying on it.</small>
        </div>
      )}

      {research.results.length > 0 && (
        <ol className="evidence-web-results">
          {research.results.map((source, index) => {
            const href = safeWebUrl(source.url);
            const date = source.publishedAt && Number.isFinite(Date.parse(source.publishedAt))
              ? new Date(source.publishedAt).toLocaleDateString()
              : null;
            return (
              <li key={`${source.url || source.title}-${index}`}>
                <span className="evidence-web-citation">[W{index + 1}]</span>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {source.title || href} <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : <strong>{source.title || "Untitled source"}</strong>}
                <small>{source.source} · {source.trustLabel}{date ? ` · ${date}` : ""}</small>
                {source.snippet && <p>{source.snippet}</p>}
              </li>
            );
          })}
        </ol>
      )}
      <small className="evidence-web-timestamp">Search completed {new Date(research.searchedAt).toLocaleString()}</small>
    </section>
  );
}
