import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema";

export interface Migration {
  version: number;
  label: string;
  up: (db: Database.Database) => void;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    label: "initial-schema",
    up: (db) => {
      console.log("RUNNING INITIAL SCHEMA MIGRATION. SCHEMA_SQL length:", SCHEMA_SQL.length);
      if (SCHEMA_SQL.includes("status text not null default 'completed'")) {
        console.log("SCHEMA_SQL CONTAINS STATUS COLUMN IN LOCATOR_RUNS");
      } else {
        console.log("SCHEMA_SQL DOES NOT CONTAIN STATUS COLUMN IN LOCATOR_RUNS!");
      }
      db.exec(SCHEMA_SQL);
      db.exec(`
        create table if not exists schema_migrations (
          version integer primary key,
          label text not null,
          applied_at text not null
        );
      `);
    }
  },
  {
    version: 2,
    label: "add-missing-columns-2026-06-10",
    up: (db) => {
      // Safely add columns if they don't exist
      try { db.exec("alter table agent_steps add column updated_at text not null default ''"); } catch (e) {}
      try { db.exec("alter table provider_settings add column project_id text references projects(id) on delete cascade"); } catch (e) {}
      try { db.exec("alter table locator_runs add column status text not null default 'completed'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column result_count integer not null default 0"); } catch (e) {}
      try { db.exec("alter table locator_results add column uri text"); } catch (e) {}
      try { db.exec("alter table locator_results add column snippet text not null default ''"); } catch (e) {}
    }
  },
  {
    version: 3,
    label: "recreate-activity-log-nullable",
    up: (db) => {
      // SQLite doesn't support dropping NOT NULL, so we recreate
      db.exec(`
        create table activity_log_new (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          event_type text not null,
          message text not null,
          ref_kind text,
          ref_id text,
          payload_json text not null default '{}',
          created_at text not null
        );
        insert into activity_log_new (id, project_id, event_type, message, ref_kind, ref_id, payload_json, created_at)
        select id, project_id, event_type, message, ref_kind, ref_id, payload_json, created_at from activity_log;
        drop table activity_log;
        alter table activity_log_new rename to activity_log;
      `);
    }
  },
  {
    version: 4,
    label: "add-canonical-url-to-sources",
    up: (db) => {
      try { db.exec("alter table sources add column canonical_url text"); } catch (e) {}
    }
  },
  {
    version: 5,
    label: "locator-runs-mode-defaults",
    up: (db) => {
      try { db.exec("alter table locator_runs add column mode text not null default 'omni_locator'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column intent text not null default 'general'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column request_json text not null default '{}'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column warnings_json text not null default '[]'"); } catch (e) {}
    }
  },
  {
    version: 6,
    label: "insight-reports-table",
    up: (db) => {
      db.exec(`
        create table if not exists insight_reports (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          cross_project_ids_json text not null default '[]',
          prompt text not null,
          mode text not null,
          frameworks_json text not null default '[]',
          report_json text not null,
          grounding_score real not null default 0,
          created_at text not null
        );
        create index if not exists idx_insight_reports_project on insight_reports(project_id, created_at desc);
      `);
    }
  },
  {
    version: 7,
    label: "graph-snapshots-table",
    up: (db) => {
      db.exec(`
        create table if not exists graph_snapshots (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          label text not null,
          nodes_json text not null,
          edges_json text not null,
          created_at text not null
        );
        create index if not exists idx_graph_snapshots_project on graph_snapshots(project_id, created_at desc);
      `);
    }
  },
  {
    version: 8,
    label: "research-lines-agent-substrate",
    up: (db) => {
      db.exec(`
        create table if not exists research_lines (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          title text not null,
          goal text not null default '',
          status text not null default 'active',
          budget_json text not null default '{}',
          metadata_json text not null default '{}',
          created_at text not null,
          updated_at text not null
        );
        create index if not exists idx_research_lines_project on research_lines(project_id, updated_at desc);

        create table if not exists research_line_pins (
          id text primary key,
          line_id text not null references research_lines(id) on delete cascade,
          ref_kind text not null,
          ref_id text not null,
          excerpt text not null default '',
          citation_label text not null default '',
          rank integer not null default 0,
          pinned_by text not null default 'user',
          anchor_health text not null default 'bound',
          client_op_id text,
          created_at text not null
        );
        create unique index if not exists idx_research_line_pins_op
          on research_line_pins(line_id, client_op_id) where client_op_id is not null;
        create index if not exists idx_research_line_pins_line on research_line_pins(line_id, rank);

        create table if not exists research_line_nodes (
          id text primary key,
          line_id text not null references research_lines(id) on delete cascade,
          kind text not null,
          content text not null,
          status text not null default 'active',
          parent_id text references research_line_nodes(id) on delete set null,
          rank integer not null default 0,
          source text not null default 'user',
          weight real not null default 1,
          links_json text not null default '[]',
          tags_json text not null default '[]',
          client_op_id text,
          created_at text not null,
          updated_at text not null
        );
        create unique index if not exists idx_research_line_nodes_op
          on research_line_nodes(line_id, client_op_id) where client_op_id is not null;
        create index if not exists idx_research_line_nodes_line on research_line_nodes(line_id, kind, rank);

        create table if not exists research_line_events (
          id text primary key,
          line_id text not null references research_lines(id) on delete cascade,
          kind text not null,
          message text not null,
          payload_json text not null default '{}',
          created_at text not null
        );
        create index if not exists idx_research_line_events_line on research_line_events(line_id, created_at desc);

        create table if not exists agent_idempotency (
          client_op_id text primary key,
          project_id text not null references projects(id) on delete cascade,
          operation text not null,
          result_json text not null,
          created_at text not null
        );
      `);
    }
  },
  {
    version: 9,
    label: "thinking-methods-method-runs",
    up: (db) => {
      db.exec(`
        create table if not exists method_runs (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          methods_json text not null default '[]',
          inputs_json text not null default '{}',
          outputs_json text not null default '{}',
          passage_ids_json text not null default '[]',
          insight_report_id text,
          created_at text not null
        );
        create index if not exists idx_method_runs_project on method_runs(project_id, created_at desc);
      `);
    }
  },
  {
    version: 10,
    label: "epistemic-objects-claims",
    up: (db) => {
      db.exec(`
        create table if not exists epistemic_objects (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          research_line_id text references research_lines(id) on delete set null,
          title text not null,
          thesis_text text not null,
          rung text not null default 'V4',
          status text not null default 'speculative',
          falsifiers_json text not null default '[]',
          method_run_id text,
          insight_report_id text,
          created_at text not null,
          updated_at text not null
        );
        create index if not exists idx_epistemic_objects_project on epistemic_objects(project_id, updated_at desc);
        create index if not exists idx_epistemic_objects_method_run on epistemic_objects(method_run_id);
      `);
      try {
        db.exec("alter table research_lines add column epistemic_object_id text references epistemic_objects(id) on delete set null");
      } catch {
        // column already present on fresh SCHEMA_SQL installs
      }
      db.exec(`
        create index if not exists idx_research_lines_epistemic_object
          on research_lines(epistemic_object_id);
      `);
    }
  },
  {
    version: 11,
    label: "epistemic-object-events-timeline",
    up: (db) => {
      db.exec(`
        create table if not exists epistemic_object_events (
          id text primary key,
          epistemic_object_id text not null references epistemic_objects(id) on delete cascade,
          kind text not null,
          message text not null,
          payload_json text not null default '{}',
          created_at text not null
        );
        create index if not exists idx_epistemic_object_events_eo
          on epistemic_object_events(epistemic_object_id, created_at asc);
      `);
    }
  },
  {
    version: 12,
    label: "forecast-shadow-calibration-ledger",
    up: (db) => {
      db.exec(`
        create table if not exists forecast_shadows (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          epistemic_object_id text not null references epistemic_objects(id) on delete cascade,
          claim_version_id text not null,
          statement text not null,
          probability real not null check (probability > 0 and probability < 1),
          resolver_uri text not null,
          resolves_at text not null,
          resolution_rule text not null,
          provenance_origin text not null,
          provenance_locator text not null,
          is_counterfactual integer not null default 0 check (is_counterfactual = 0),
          status text not null default 'open' check (status in ('open', 'resolved', 'void')),
          resolution_outcome integer check (resolution_outcome in (0, 1)),
          resolution_source_uri text,
          resolution_evidence_json text,
          early_resolution_basis text,
          early_resolution_audit_uri text,
          early_resolution_auditor text,
          brier_score real,
          log_score real,
          void_reason text,
          void_evidence_uri text,
          created_at text not null,
          resolved_at text,
          voided_at text
        );

        create index if not exists idx_forecast_shadows_project
          on forecast_shadows(project_id, status, resolves_at);
        create index if not exists idx_forecast_shadows_claim
          on forecast_shadows(epistemic_object_id, claim_version_id, created_at);

        create trigger if not exists forecast_shadows_identity_immutable
        before update of project_id, epistemic_object_id, claim_version_id, statement, probability,
          resolver_uri, resolves_at, resolution_rule, provenance_origin, provenance_locator, is_counterfactual
        on forecast_shadows
        begin
          select raise(abort, 'forecast identity and probability are immutable');
        end;

        create trigger if not exists forecast_shadows_exact_project_binding
        before insert on forecast_shadows
        when not exists (
          select 1 from epistemic_objects
          where id = new.epistemic_object_id and project_id = new.project_id
        )
        begin
          select raise(abort, 'forecast requires exact project and epistemic-object binding');
        end;

        create trigger if not exists forecast_shadows_valid_lifecycle
        before update on forecast_shadows
        when old.status = 'open' and (
          (new.status = 'open' and (
            new.resolution_outcome is not null or new.resolution_source_uri is not null
            or new.resolution_evidence_json is not null or new.resolved_at is not null
            or new.brier_score is not null or new.log_score is not null
            or new.void_reason is not null or new.void_evidence_uri is not null or new.voided_at is not null
          ))
          or (new.status = 'resolved' and (
            new.resolution_outcome is null or new.resolution_source_uri is null
            or new.resolution_evidence_json is null or new.resolved_at is null
            or new.brier_score is null or new.log_score is null
            or new.void_reason is not null or new.void_evidence_uri is not null or new.voided_at is not null
            or (julianday(new.resolved_at) < julianday(new.resolves_at) and (
              new.early_resolution_basis is null or new.early_resolution_audit_uri is null
              or new.early_resolution_auditor is null
            ))
          ))
          or (new.status = 'void' and (
            new.void_reason is null or new.void_evidence_uri is null or new.voided_at is null
            or new.resolution_outcome is not null or new.resolution_source_uri is not null
            or new.resolution_evidence_json is not null or new.resolved_at is not null
            or new.brier_score is not null or new.log_score is not null
          ))
        )
        begin
          select raise(abort, 'invalid forecast lifecycle transition');
        end;

        create trigger if not exists forecast_shadows_terminal_immutable
        before update on forecast_shadows
        when old.status <> 'open'
        begin
          select raise(abort, 'terminal forecast state is immutable');
        end;

        create table if not exists forecast_shadow_events (
          id text primary key,
          forecast_shadow_id text not null references forecast_shadows(id) on delete cascade,
          sequence integer not null,
          kind text not null check (kind in ('created', 'resolved', 'voided')),
          payload_json text not null,
          created_at text not null,
          unique(forecast_shadow_id, sequence)
        );
        create index if not exists idx_forecast_shadow_events_forecast
          on forecast_shadow_events(forecast_shadow_id, sequence asc);

        create trigger if not exists forecast_shadow_events_immutable
        before update on forecast_shadow_events
        begin
          select raise(abort, 'forecast audit events are append-only');
        end;


        create trigger if not exists forecast_shadow_events_no_direct_delete
        before delete on forecast_shadow_events
        when exists (select 1 from forecast_shadows where id = old.forecast_shadow_id)
        begin
          select raise(abort, 'forecast audit events are append-only');
        end;
      `);
    }
  },
  {
    version: 13,
    label: "owner-adjudication-ledger",
    up: (db) => {
      db.exec(`
        create table if not exists owner_adjudication_tasks (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          epistemic_object_id text not null references epistemic_objects(id) on delete cascade,
          claim_version_id text not null,
          assigned_owner_id text not null,
          prompt text not null,
          assignment_provenance_locator text not null,
          status text not null default 'open' check (status in ('open', 'terminal')),
          terminal_outcome text check (terminal_outcome in ('accepted', 'rejected', 'inconclusive')),
          terminal_evidence_json text,
          terminal_provenance_locator text,
          created_at text not null,
          assigned_at text not null,
          resolved_at text
        );
        create index if not exists idx_owner_adjudication_tasks_project
          on owner_adjudication_tasks(project_id, status, created_at);
        create index if not exists idx_owner_adjudication_tasks_claim
          on owner_adjudication_tasks(epistemic_object_id, claim_version_id, created_at);

        create trigger if not exists owner_adjudication_tasks_identity_immutable
        before update of project_id, epistemic_object_id, claim_version_id, assigned_owner_id,
          prompt, assignment_provenance_locator, created_at, assigned_at
        on owner_adjudication_tasks
        begin
          select raise(abort, 'owner adjudication task identity is immutable');
        end;
        create trigger if not exists owner_adjudication_tasks_exact_project_binding
        before insert on owner_adjudication_tasks
        when not exists (
          select 1 from epistemic_objects
          where id = new.epistemic_object_id and project_id = new.project_id
        )
        begin
          select raise(abort, 'owner adjudication requires exact project and epistemic-object binding');
        end;
        create trigger if not exists owner_adjudication_tasks_valid_initial_state
        before insert on owner_adjudication_tasks
        when new.status <> 'open' or new.terminal_outcome is not null
          or new.terminal_evidence_json is not null or new.terminal_provenance_locator is not null
          or new.resolved_at is not null
        begin
          select raise(abort, 'owner adjudication task must begin open without a terminal outcome');
        end;
        create trigger if not exists owner_adjudication_tasks_valid_lifecycle
        before update on owner_adjudication_tasks
        when old.status = 'open' and (
          (new.status = 'open' and (
            new.terminal_outcome is not null or new.terminal_evidence_json is not null
            or new.terminal_provenance_locator is not null or new.resolved_at is not null
          ))
          or (new.status = 'terminal' and (
            new.terminal_outcome is null or new.terminal_evidence_json is null
            or new.terminal_provenance_locator is null or new.resolved_at is null
          ))
        )
        begin
          select raise(abort, 'invalid owner adjudication lifecycle transition');
        end;
        create trigger if not exists owner_adjudication_tasks_terminal_immutable
        before update on owner_adjudication_tasks
        when old.status = 'terminal'
        begin
          select raise(abort, 'terminal owner adjudication state is immutable');
        end;

        create table if not exists owner_adjudication_events (
          id text primary key,
          owner_adjudication_task_id text not null references owner_adjudication_tasks(id) on delete cascade,
          sequence integer not null,
          kind text not null check (kind in ('created', 'assigned', 'terminal')),
          payload_json text not null,
          created_at text not null,
          unique(owner_adjudication_task_id, sequence)
        );
        create index if not exists idx_owner_adjudication_events_task
          on owner_adjudication_events(owner_adjudication_task_id, sequence asc);
        create trigger if not exists owner_adjudication_events_immutable
        before update on owner_adjudication_events
        begin
          select raise(abort, 'owner adjudication audit events are append-only');
        end;
        create trigger if not exists owner_adjudication_events_no_direct_delete
        before delete on owner_adjudication_events
        when exists (select 1 from owner_adjudication_tasks where id = old.owner_adjudication_task_id)
        begin
          select raise(abort, 'owner adjudication audit events are append-only');
        end;
      `);
    }
  },
  {
    version: 14,
    label: "egress-decisions-and-content-sha256",
    up: (db) => {
      const columns = db.prepare("pragma table_info(documents)").all() as Array<{ name: string }>;
      if (!columns.some((column) => column.name === "content_sha256")) {
        db.exec("alter table documents add column content_sha256 text");
      }
      db.exec(`
        create table if not exists egress_decisions (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          provider_id text not null,
          destination_host text not null,
          byte_count integer not null,
          decision text not null check (decision in ('allow', 'deny')),
          created_at text not null
        );
        create index if not exists idx_egress_decisions_project on egress_decisions(project_id, created_at);
      `);
    }
  },
  {
    version: 15,
    label: "project-room-turns",
    up: (db) => {
      db.exec(`
        create table if not exists project_rooms (
          project_id text primary key references projects(id) on delete cascade,
          created_at text not null
        );
        create table if not exists room_turns (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          author text not null,
          question text not null,
          method text not null,
          claim text not null,
          claim_key text not null,
          body text not null default '',
          client_op_id text,
          created_at text not null
        );
        create unique index if not exists idx_room_turns_op
          on room_turns(project_id, client_op_id) where client_op_id is not null;
        create index if not exists idx_room_turns_project on room_turns(project_id, created_at);
        create index if not exists idx_room_turns_claim on room_turns(project_id, claim_key);
        create table if not exists room_turn_links (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          from_turn_id text not null references room_turns(id) on delete cascade,
          to_turn_id text not null references room_turns(id) on delete cascade,
          relation text not null check (relation in ('fault', 'confirmation', 'reproduce', 'supersedes')),
          created_at text not null
        );
        create index if not exists idx_room_turn_links_to on room_turn_links(to_turn_id, relation);
        create index if not exists idx_room_turn_links_from on room_turn_links(from_turn_id);
        create table if not exists room_turn_votes (
          turn_id text not null references room_turns(id) on delete cascade,
          author text not null,
          value integer not null check (value in (-1, 1)),
          created_at text not null,
          primary key (turn_id, author)
        );
        insert into project_rooms (project_id, created_at)
        select id, created_at from projects
        where not exists (
          select 1 from project_rooms where project_rooms.project_id = projects.id
        );
      `);
    }
  },
  {
    version: 16,
    label: "room-turns-on-lines",
    up: (db) => {
      const columns = db.prepare("pragma table_info(room_turns)").all() as Array<{ name: string }>;
      if (!columns.some((column) => column.name === "line_id")) {
        db.exec("alter table room_turns add column line_id text");
      }
      db.exec("create index if not exists idx_room_turns_line on room_turns(line_id, created_at)");
      const link = db.prepare(
        "select sql from sqlite_master where type = 'table' and name = 'room_turn_links'"
      ).get() as { sql: string } | undefined;
      if (link && !link.sql.includes("'reply'")) {
        db.exec(`
          create table room_turn_links_new (
            id text primary key,
            project_id text not null references projects(id) on delete cascade,
            from_turn_id text not null references room_turns(id) on delete cascade,
            to_turn_id text not null references room_turns(id) on delete cascade,
            relation text not null check (relation in ('fault', 'confirmation', 'reproduce', 'supersedes', 'reply')),
            created_at text not null
          );
          insert into room_turn_links_new (id, project_id, from_turn_id, to_turn_id, relation, created_at)
          select id, project_id, from_turn_id, to_turn_id, relation, created_at from room_turn_links;
          drop table room_turn_links;
          alter table room_turn_links_new rename to room_turn_links;
          create index if not exists idx_room_turn_links_to on room_turn_links(to_turn_id, relation);
          create index if not exists idx_room_turn_links_from on room_turn_links(from_turn_id);
        `);
      }
    }
  },
  {
    version: 17,
    label: "watchlist-standing-egress-and-auto-ingest",
    up: (db) => {
      const columns = db.prepare("pragma table_info(locator_watchlists)").all() as Array<{ name: string }>;
      if (!columns.length) return;
      if (!columns.some((column) => column.name === "standing_egress_approval")) {
        db.exec("alter table locator_watchlists add column standing_egress_approval integer not null default 0");
      }
      if (!columns.some((column) => column.name === "auto_ingest")) {
        db.exec("alter table locator_watchlists add column auto_ingest integer not null default 0");
      }
    }
  }
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

export function getSchemaVersion(db: Database.Database): number {
  const table = db.prepare(
    "select name from sqlite_master where type = 'table' and name = 'schema_migrations'"
  ).get() as { name: string } | undefined;

  if (!table) return 0;

  const row = db.prepare(
    "select max(version) as version from schema_migrations"
  ).get() as { version: number | null } | undefined;

  return row?.version ?? 0;
}

export function runMigrations(db: Database.Database) {
  const applied: number[] = [];

  db.transaction(() => {
    db.exec(`
      create table if not exists schema_migrations (
        version integer primary key,
        label text not null,
        applied_at text not null
      );
    `);

    const insertVersion = db.prepare(
      "insert or ignore into schema_migrations (version, label, applied_at) values (?, ?, ?)"
    );

    for (const migration of MIGRATIONS) {
      const row = db.prepare(
        "select version from schema_migrations where version = ?"
      ).get(migration.version) as { version: number } | undefined;

      if (row) continue;

      migration.up(db);
      insertVersion.run(migration.version, migration.label, new Date().toISOString());
      applied.push(migration.version);
    }
  })();

  return {
    applied,
    current: getSchemaVersion(db)
  };
}
