import { getDb, json, nowIso, parseJson } from "../db/index";
import { importFlashcardsSchema } from "../../shared/contracts";
import { id } from "./common";

export interface FlashcardPair {
  front: string;
  back: string;
}

export function parseFlashcardsFromMarkdown(content: string): FlashcardPair[] {
  const cards: FlashcardPair[] = [];
  const normalized = content.replace(/\r\n/g, "\n");

  const frontBackBlocks = normalized.split(/(?=^\*\*Front:\*\*|^Front:|^###\s*Card\s+\d+)/gim);
  for (const block of frontBackBlocks) {
    const frontMatch = block.match(/(?:\*\*Front:\*\*|Front:)\s*([\s\S]*?)(?=(?:\*\*Back:\*\*|Back:)|$)/i);
    const backMatch = block.match(/(?:\*\*Back:\*\*|Back:)\s*([\s\S]*?)(?=(?:\*\*Front:\*\*|Front:|^###\s*Card|\n---|\n##\s|$))/i);
    if (frontMatch && backMatch) {
      cards.push({ front: frontMatch[1].trim(), back: backMatch[1].trim() });
    }
  }
  if (cards.length) return cards;

  const qaBlocks = normalized.split(/(?=^Q[:.])/gim);
  for (const block of qaBlocks) {
    const qMatch = block.match(/^Q[:.]\s*([\s\S]*?)(?=^A[:.]|$)/im);
    const aMatch = block.match(/^A[:.]\s*([\s\S]*?)(?=^Q[:.]|$)/im);
    if (qMatch && aMatch) {
      cards.push({ front: qMatch[1].trim(), back: aMatch[1].trim() });
    }
  }
  return cards;
}

export type ReviewRating = "again" | "hard" | "good" | "easy";

export interface FlashcardScheduling {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  dueAt: string;
  lastReviewedAt: string | null;
}

export interface FlashcardRecord {
  id: string;
  projectId: string;
  front: string;
  back: string;
  scheduling: FlashcardScheduling;
  createdAt: string;
  updatedAt: string;
}

function defaultScheduling(): FlashcardScheduling {
  return {
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    dueAt: new Date().toISOString(),
    lastReviewedAt: null
  };
}

export function applyReviewRating(scheduling: FlashcardScheduling, rating: ReviewRating): FlashcardScheduling {
  const now = new Date();
  let { intervalDays, easeFactor, repetitions } = scheduling;

  if (rating === "again") {
    repetitions = 0;
    intervalDays = 1;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
  } else if (rating === "hard") {
    repetitions += 1;
    intervalDays = Math.max(1, Math.round((intervalDays || 1) * 1.2));
    easeFactor = Math.max(1.3, easeFactor - 0.05);
  } else if (rating === "good") {
    repetitions += 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 3;
    else intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
  } else {
    repetitions += 1;
    easeFactor = Math.min(3.0, easeFactor + 0.15);
    intervalDays = repetitions === 1
      ? 2
      : Math.max(1, Math.round(Math.max(intervalDays, 1) * easeFactor * 1.3));
  }

  const due = new Date(now);
  due.setDate(due.getDate() + intervalDays);

  return {
    intervalDays,
    easeFactor,
    repetitions,
    dueAt: due.toISOString(),
    lastReviewedAt: now.toISOString()
  };
}

function rowToFlashcard(row: Record<string, unknown>): FlashcardRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    front: String(row.front),
    back: String(row.back),
    scheduling: parseJson(String(row.scheduling_json), defaultScheduling()) as FlashcardScheduling,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function importFlashcards(
  projectId: string,
  pairs: Array<{ front: string; back: string }>,
  sourceRef: Record<string, unknown> = {}
) {
  const db = getDb();
  const timestamp = nowIso();
  const ids: string[] = [];

  for (const pair of pairs.slice(0, 120)) {
    const front = pair.front.trim();
    const back = pair.back.trim();
    if (!front || !back) continue;
    const cardId = id("fc");
    db.prepare(`
      insert into flashcards (id, project_id, source_ref_json, front, back, scheduling_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cardId,
      projectId,
      json(sourceRef),
      front,
      back,
      json(defaultScheduling()),
      timestamp,
      timestamp
    );
    ids.push(cardId);
  }

  return { imported: ids.length, ids };
}

export function listDueFlashcards(projectId: string, limit = 50) {
  const db = getDb();
  const now = nowIso();
  const rows = db.prepare(`
    select * from flashcards
    where project_id = ? and json_extract(scheduling_json, '$.dueAt') <= ?
    order by json_extract(scheduling_json, '$.dueAt') asc
    limit ?
  `).all(projectId, now, limit) as Array<Record<string, unknown>>;

  return {
    dueCount: rows.length,
    cards: rows.map(rowToFlashcard)
  };
}

function endOfTomorrowIso(now = new Date()) {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + 1);
  return end.toISOString();
}

export function getFlashcardScheduleSummary(projectId: string) {
  const cards = listFlashcardDeck(projectId);
  const now = new Date();
  const nowIsoValue = now.toISOString();
  const tomorrowEnd = endOfTomorrowIso(now);

  let dueNow = 0;
  let dueTomorrow = 0;
  let nextDueAt: string | null = null;

  for (const card of cards) {
    const dueAt = card.scheduling.dueAt;
    if (dueAt <= nowIsoValue) {
      dueNow += 1;
    } else if (dueAt <= tomorrowEnd) {
      dueTomorrow += 1;
    }
    if (!nextDueAt || dueAt < nextDueAt) {
      nextDueAt = dueAt;
    }
  }

  return {
    totalCards: cards.length,
    dueNow,
    dueTomorrow,
    nextDueAt
  };
}

export function listFlashcardDeck(projectId: string, limit = 120) {
  const db = getDb();
  const rows = db.prepare(`
    select * from flashcards where project_id = ? order by updated_at desc limit ?
  `).all(projectId, limit) as Array<Record<string, unknown>>;
  return rows.map(rowToFlashcard);
}

export function reviewFlashcard(cardId: string, rating: ReviewRating) {
  const db = getDb();
  const row = db.prepare("select * from flashcards where id = ?").get(cardId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Flashcard not found");

  const current = parseJson(String(row.scheduling_json), defaultScheduling()) as FlashcardScheduling;
  const next = applyReviewRating(current, rating);
  const timestamp = nowIso();

  db.prepare(`
    update flashcards set scheduling_json = ?, updated_at = ? where id = ?
  `).run(json(next), timestamp, cardId);

  return rowToFlashcard({
    ...row,
    scheduling_json: json(next),
    updated_at: timestamp
  });
}

export function importProjectFlashcards(projectId: string, input: unknown) {
  const parsed = importFlashcardsSchema.parse(input);

  if (parsed.cards?.length) {
    return importFlashcards(projectId, parsed.cards, { artifactId: parsed.artifactId ?? null });
  }

  const artifact = getDb()
    .prepare("select id, content, type from artifacts where id = ? and project_id = ?")
    .get(parsed.artifactId, projectId) as { id: string; content: string; type: string } | undefined;
  if (!artifact) throw new Error("Artifact not found");
  const pairs = parseFlashcardsFromMarkdown(artifact.content);
  if (!pairs.length) throw new Error("No flashcards found in artifact content");
  return importFlashcards(projectId, pairs, { artifactId: artifact.id, artifactType: artifact.type });
}
