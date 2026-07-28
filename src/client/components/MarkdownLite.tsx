import { markdownToHtml } from "../utils/markdown";

export function MarkdownLite({ content }: { content: string }) {
  return <div className="markdown-lite" dangerouslySetInnerHTML={{ __html: markdownToHtml(content) }} />;
}
