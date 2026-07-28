import { useEffect, useMemo, useRef } from "react";
import { markdownToHtmlWithCitations } from "../utils/markdown";

interface CitationMarkdownProps {
  content: string;
  onCitationClick?: (index: number) => void;
}

export function CitationMarkdown({ content, onCitationClick }: CitationMarkdownProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => markdownToHtmlWithCitations(content), [content]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !onCitationClick) return;

    function handleClick(event: MouseEvent) {
      const target = (event.target as HTMLElement | null)?.closest("[data-citation-index]") as HTMLElement | null;
      if (!target) return;
      event.preventDefault();
      const index = Number(target.dataset.citationIndex);
      if (Number.isFinite(index) && index > 0) onCitationClick!(index);
    }

    container.addEventListener("click", handleClick);
    return () => container.removeEventListener("click", handleClick);
  }, [onCitationClick, content]);

  return (
    <div
      ref={containerRef}
      className="markdown-lite citation-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
