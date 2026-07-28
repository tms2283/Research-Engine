function linkInlineCitations(value: string) {
  return value.replace(
    /\[S(\d+)\]/g,
    '<button type="button" class="citation-link" data-citation-index="$1" title="Open cited passage in Reader">[S$1]</button>'
  );
}

export function markdownToHtml(markdown: string) {
  const blocks = markdown.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block) => {
    if (block.startsWith("# ")) return `<h1>${escapeHtml(block.slice(2))}</h1>`;
    if (block.startsWith("## ")) return `<h2>${escapeHtml(block.slice(3))}</h2>`;
    if (block.startsWith("> ")) return `<blockquote>${escapeHtml(block.slice(2))}</blockquote>`;
    if (block.includes("\n- ")) {
      const items = block
        .split(/\n/)
        .filter((line) => line.startsWith("- "))
        .map((line) => `<li>${linkInlineCitations(escapeHtml(line.slice(2)))}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    }
    return `<p>${linkInlineCitations(escapeHtml(block).replace(/\n/g, "<br />"))}</p>`;
  }).join("");
}

export function markdownToHtmlWithCitations(markdown: string) {
  return markdownToHtml(markdown);
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function stripHtml(value: string) {
  return value.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}
