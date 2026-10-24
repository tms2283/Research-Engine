import { getDb, nowIso } from "../db/index";
import { listRoomTurnsSchema, postRoomTurnSchema, roomVoteSchema } from "../../shared/contracts";
import { id } from "./common";

export type RoomRelation = "fault" | "confirmation" | "reproduce" | "supersedes" | "reply";

export interface RoomVoteTally {
  up: number;
  down: number;
}

export interface RoomTurn {
  id: string;
  projectId: string;
  lineId: string | null;
  author: string;
  question: string;
  method: string;
  claim: string;
  createdAt: string;
  counts: boolean;
  votes: RoomVoteTally;
}

export interface RoomTurnDetail extends RoomTurn {
  body: string;
  answered: { turnId: string; relation: RoomRelation } | null;
  replacedBy: Array<{ id: string; author: string; method: string; claim: string }>;
}

interface TurnRow {
  id: string;
  project_id: string;
  line_id: string | null;
  author: string;
  question: string;
  method: string;
  claim: string;
  body: string;
  created_at: string;
}

const TURN_COLUMNS = "id, project_id, line_id, author, question, method, claim, body, created_at";

function claimKey(claim: string): string {
  return claim.trim().toLowerCase().replace(/\s+/g, " ");
}

function requireProject(projectId: string) {
  const row = getDb().prepare("select id, created_at from projects where id = ?").get(projectId) as
    | { id: string; created_at: string }
    | undefined;
  if (!row) throw new Error("Project not found");
  return row;
}

export function ensureProjectRoom(projectId: string): { projectId: string; createdAt: string } {
  const project = requireProject(projectId);
  const db = getDb();
  db.prepare("insert or ignore into project_rooms (project_id, created_at) values (?, ?)").run(project.id, project.created_at);
  const room = db.prepare("select project_id, created_at from project_rooms where project_id = ?").get(projectId) as {
    project_id: string;
    created_at: string;
  };
  return { projectId: room.project_id, createdAt: room.created_at };
}

function supersededIds(projectId: string): Set<string> {
  const rows = getDb().prepare(`
    select to_turn_id from room_turn_links
    where project_id = ? and relation = 'supersedes'
  `).all(projectId) as Array<{ to_turn_id: string }>;
  return new Set(rows.map((row) => row.to_turn_id));
}

function voteTallies(projectId: string): Map<string, RoomVoteTally> {
  const rows = getDb().prepare(`
    select v.turn_id, v.value, count(*) as n
    from room_turn_votes v
    join room_turns t on t.id = v.turn_id
    where t.project_id = ?
    group by v.turn_id, v.value
  `).all(projectId) as Array<{ turn_id: string; value: number; n: number }>;
  const tallies = new Map<string, RoomVoteTally>();
  for (const row of rows) {
    const tally = tallies.get(row.turn_id) ?? { up: 0, down: 0 };
    if (row.value === 1) tally.up = row.n;
    if (row.value === -1) tally.down = row.n;
    tallies.set(row.turn_id, tally);
  }
  return tallies;
}

function toTurn(row: TurnRow, superseded: Set<string>, votes: Map<string, RoomVoteTally>): RoomTurn {
  return {
    id: row.id,
    projectId: row.project_id,
    lineId: row.line_id,
    author: row.author,
    question: row.question,
    method: row.method,
    claim: row.claim,
    createdAt: row.created_at,
    counts: !superseded.has(row.id),
    votes: votes.get(row.id) ?? { up: 0, down: 0 }
  };
}

function readTurn(turnId: string): TurnRow {
  const row = getDb().prepare(`
    select ${TURN_COLUMNS}
    from room_turns where id = ?
  `).get(turnId) as TurnRow | undefined;
  if (!row) throw new Error("Turn not found");
  return row;
}

function requireLine(projectId: string, lineId: string) {
  const line = getDb().prepare("select id, project_id from research_lines where id = ?").get(lineId) as
    | { id: string; project_id: string }
    | undefined;
  if (!line) throw new Error("Research line not found");
  if (line.project_id !== projectId) throw new Error("Research line is in another project");
  return line;
}

function priorResults(projectId: string, key: string, exceptId: string, lineId: string | null): RoomTurn[] {
  const superseded = supersededIds(projectId);
  const votes = voteTallies(projectId);
  const rows = lineId
    ? getDb().prepare(`
        select ${TURN_COLUMNS}
        from room_turns
        where project_id = ? and claim_key = ? and id != ? and line_id = ?
        order by created_at asc
      `).all(projectId, key, exceptId, lineId) as TurnRow[]
    : getDb().prepare(`
        select ${TURN_COLUMNS}
        from room_turns
        where project_id = ? and claim_key = ? and id != ?
        order by created_at asc
      `).all(projectId, key, exceptId) as TurnRow[];
  return rows.map((row) => toTurn(row, superseded, votes));
}

export function getProjectRoom(projectId: string) {
  const room = ensureProjectRoom(projectId);
  const count = getDb().prepare("select count(*) as n from room_turns where project_id = ?").get(projectId) as { n: number };
  return { ...room, turnCount: count.n };
}

export function postRoomTurn(input: unknown) {
  const parsed = postRoomTurnSchema.parse(input);
  const db = getDb();
  ensureProjectRoom(parsed.projectId);
  const key = claimKey(parsed.claim);

  const write = db.transaction(() => {
    if (parsed.clientOpId) {
      const existing = db.prepare(
        "select id from room_turns where project_id = ? and client_op_id = ?"
      ).get(parsed.projectId, parsed.clientOpId) as { id: string } | undefined;
      if (existing) return { created: false, id: existing.id };
    }

    const lineId = parsed.lineId ?? null;
    if (lineId) requireLine(parsed.projectId, lineId);

    let answeredTurnId: string | null = null;
    if (parsed.targetTurnId) {
      const target = db.prepare("select id, project_id, line_id from room_turns where id = ?").get(parsed.targetTurnId) as
        | { id: string; project_id: string; line_id: string | null }
        | undefined;
      if (!target) throw new Error("Turn not found");
      if (target.project_id !== parsed.projectId) throw new Error("Turn is in another project");
      if ((target.line_id ?? null) !== lineId) throw new Error("Turn is on another line");
      answeredTurnId = target.id;
    }

    const turnId = id("turn");
    const timestamp = nowIso();
    db.prepare(`
      insert into room_turns (
        id, project_id, line_id, author, question, method, claim, claim_key, body, client_op_id, created_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      turnId,
      parsed.projectId,
      lineId,
      parsed.author,
      parsed.question,
      parsed.method,
      parsed.claim.trim(),
      key,
      parsed.body ?? "",
      parsed.clientOpId ?? null,
      timestamp
    );

    if (parsed.relation && answeredTurnId) {
      db.prepare(`
        insert into room_turn_links (id, project_id, from_turn_id, to_turn_id, relation, created_at)
        values (?, ?, ?, ?, ?, ?)
      `).run(id("rlink"), parsed.projectId, turnId, answeredTurnId, parsed.relation, timestamp);
    }

    return { created: true, id: turnId };
  });

  const written = write();
  const row = readTurn(written.id);
  const superseded = supersededIds(parsed.projectId);
  const votes = voteTallies(parsed.projectId);
  return {
    created: written.created,
    turn: toTurn(row, superseded, votes),
    priorResults: priorResults(parsed.projectId, claimKey(row.claim), row.id, row.line_id)
  };
}

export function listRoomTurns(input: unknown) {
  const parsed = listRoomTurnsSchema.parse(input);
  ensureProjectRoom(parsed.projectId);
  if (parsed.lineId) requireLine(parsed.projectId, parsed.lineId);
  const superseded = supersededIds(parsed.projectId);
  const votes = voteTallies(parsed.projectId);
  const lineClause = parsed.lineId ? " and t.line_id = ?" : "";
  const rows = parsed.unansweredFor
    ? getDb().prepare(`
        select ${TURN_COLUMNS}
        from room_turns t
        where t.project_id = ?
          and t.author != ?
          ${lineClause}
          and not exists (
            select 1 from room_turn_links l
            join room_turns reply on reply.id = l.from_turn_id
            where l.to_turn_id = t.id and reply.author = ?
          )
        order by t.created_at asc
      `).all(
        ...[parsed.projectId, parsed.unansweredFor, ...(parsed.lineId ? [parsed.lineId] : []), parsed.unansweredFor]
      ) as TurnRow[]
    : getDb().prepare(`
        select ${TURN_COLUMNS}
        from room_turns t where t.project_id = ? ${lineClause}
        order by t.created_at asc
      `).all(...[parsed.projectId, ...(parsed.lineId ? [parsed.lineId] : [])]) as TurnRow[];
  return {
    projectId: parsed.projectId,
    lineId: parsed.lineId ?? null,
    unansweredFor: parsed.unansweredFor ?? null,
    turns: rows.map((row) => toTurn(row, superseded, votes))
  };
}

export function getRoomTurn(projectId: string, turnId: string): RoomTurnDetail {
  ensureProjectRoom(projectId);
  const row = readTurn(turnId);
  if (row.project_id !== projectId) throw new Error("Turn is in another project");
  const superseded = supersededIds(projectId);
  const votes = voteTallies(projectId);
  const answered = getDb().prepare(`
    select to_turn_id, relation from room_turn_links where from_turn_id = ?
  `).get(turnId) as { to_turn_id: string; relation: RoomRelation } | undefined;
  const replacedBy = getDb().prepare(`
    select t.id, t.author, t.method, t.claim
    from room_turn_links l
    join room_turns t on t.id = l.from_turn_id
    where l.to_turn_id = ? and l.relation = 'supersedes'
    order by t.created_at asc
  `).all(turnId) as Array<{ id: string; author: string; method: string; claim: string }>;
  return {
    ...toTurn(row, superseded, votes),
    body: row.body,
    answered: answered ? { turnId: answered.to_turn_id, relation: answered.relation } : null,
    replacedBy
  };
}

export function castRoomVote(input: unknown) {
  const parsed = roomVoteSchema.parse(input);
  ensureProjectRoom(parsed.projectId);
  const row = readTurn(parsed.turnId);
  if (row.project_id !== parsed.projectId) throw new Error("Turn is in another project");
  getDb().prepare(`
    insert into room_turn_votes (turn_id, author, value, created_at)
    values (?, ?, ?, ?)
    on conflict(turn_id, author) do update set value = excluded.value, created_at = excluded.created_at
  `).run(parsed.turnId, parsed.author, parsed.value, nowIso());
  return getRoomTurn(parsed.projectId, parsed.turnId);
}
