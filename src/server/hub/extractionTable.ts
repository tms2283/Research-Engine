import { z } from "zod";
import { getDb } from "../db/index";
import { hybridSearch } from "./retrieval";

export const extractionTableRequestSchema = z.object({
  projectId: z.string().min(1),
  query: z.string().min(2).max(500).optional(),
  sourceIds: z.array(z.string().min(1)).max(25).optional(),
  columns: z.array(z.object({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(120),
    hint: z.string().max(300).optional()
  })).min(1).max(12).default([
    { id: "method", label: "Method" },
    { id: "sample_size", label: "Sample size" },
    { id: "finding", label: "Key finding" },
    { id: "limitation", label: "Limitation" }
  ])
});

export interface ExtractionTableCell {
  columnId: string;
  value: string;
  citationIndex: number;
  passageId: string;
  sourceId: string;
}

export interface ExtractionTableRow {
  sourceId: string;
  sourceTitle: string;
  passageId: string;
  passageTitle: string;
  cells: ExtractionTableCell[];
}

export interface ExtractionTableResult {
  query: string;
  columns: Array<{ id: string; label: string; hint?: string }>;
  rows: ExtractionTableRow[];
  coverageNote: string;
}

const COLUMN_EXTRACTORS: Record<string, (text: string) => string | null> = {
  sample_size: (text) => {
    const match = text.match(/\bn\s*=\s*([\d,]+)/i) || text.match(/(\d[\d,]*)\s+participants/i);
    return match ? match[1].replace(/,/g, "") : null;
  },
  method: (text) => {
    const methods = ["randomized controlled trial", "meta-analysis", "systematic review", "survey", "case study", "experiment", "observational study", "qualitative interview"];
    const lower = text.toLowerCase();
    const hit = methods.find((method) => lower.includes(method));
    return hit ? hit.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  },
  finding: (text) => {
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 30);
    const hit = sentences.find((sentence) => /\b(found|showed|demonstrated|suggests|indicates|results)\b/i.test(sentence));
    return hit ? hit.slice(0, 220) : (sentences[0]?.slice(0, 220) ?? null);
  },
  limitation: (text) => {
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20);
    const hit = sentences.find((sentence) => /\blimit|constraint|caveat|uncertain|future work\b/i.test(sentence));
    return hit ? hit.slice(0, 220) : null;
  },
  effect_size: (text) => {
    const match = text.match(/\b(Cohen's d|odds ratio|hazard ratio|RR|OR|HR)\s*[:=]?\s*([\d.]+)/i);
    return match ? `${match[1]} ${match[2]}` : null;
  },
  year: (text) => {
    const match = text.match(/\b(19|20)\d{2}\b/);
    return match ? match[0] : null;
  }
};

function extractForColumn(columnId: string, hint: string | undefined, text: string): string | null {
  const extractor = COLUMN_EXTRACTORS[columnId];
  if (extractor) {
    const value = extractor(text);
    if (value) return value;
  }
  if (hint) {
    const pattern = new RegExp(`${hint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[:\\s]+([^\\n.]{8,180})`, "i");
    const match = text.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

export async function buildExtractionTable(input: unknown): Promise<ExtractionTableResult> {
  const parsed = extractionTableRequestSchema.parse(input);
  const query = parsed.query?.trim() || "research evidence";
  const hits = await hybridSearch({
    projectId: parsed.projectId,
    query,
    limit: 24,
    sourceIds: parsed.sourceIds
  });

  const db = getDb();
  const bySource = new Map<string, ExtractionTableRow>();

  hits.forEach((hit, index) => {
    const citationIndex = index + 1;
    const source = db.prepare("select title from sources where id = ?").get(hit.sourceId) as { title: string } | undefined;
    const sourceTitle = source?.title || hit.title || "Source";
    const cells: ExtractionTableCell[] = [];

    for (const column of parsed.columns) {
      const value = extractForColumn(column.id, column.hint, hit.content);
      if (!value) continue;
      cells.push({
        columnId: column.id,
        value,
        citationIndex,
        passageId: hit.passageId,
        sourceId: hit.sourceId
      });
    }

    if (!cells.length) return;

    const existing = bySource.get(hit.sourceId);
    if (!existing || cells.length > existing.cells.length) {
      bySource.set(hit.sourceId, {
        sourceId: hit.sourceId,
        sourceTitle,
        passageId: hit.passageId,
        passageTitle: hit.title,
        cells
      });
    }
  });

  const rows = [...bySource.values()].sort((a, b) => b.cells.length - a.cells.length);

  return {
    query,
    columns: parsed.columns,
    rows,
    coverageNote: rows.length
      ? `Extracted ${rows.length} source row(s) from ${hits.length} retrieved passage(s). Empty cells mean the passage did not mention that field — not a failed search.`
      : `No extractable fields found in ${hits.length} retrieved passage(s). Try broadening the query or ingesting more sources.`
  };
}
