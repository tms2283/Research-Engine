export const SCHEMA_SQL = `

create table if not exists activity_log (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  event_type text not null,
  message text not null,
  ref_kind text,
  ref_id text,
  payload_json text not null default '{}',
  created_at text not null
);
create table if not exists workspaces (
  id text primary key,
  name text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists projects (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  description text,
  default_depth text not null default 'student',
  autonomy_level text not null default 'guided',
  egress_mode text not null default 'local_only',
  archived_at text,
  created_at text not null,
  updated_at text not null
);

create table if not exists sources (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  title text not null,
  uri text,
  canonical_url text,
  hash text not null,
  trust_label text not null,
  status text not null default 'pending',
  summary text,
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists documents (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  title text not null,
  kind text not null,
  extraction_method text not null,
  word_count integer not null default 0,
  quality_score real not null default 1.0,
  raw_path text,
  content_sha256 text,
  created_at text not null
);

create table if not exists sections (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  document_id text not null references documents(id) on delete cascade,
  title text,
  ordinal integer not null,
  char_start integer not null default 0,
  char_end integer not null default 0
);

create table if not exists passages (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  document_id text not null references documents(id) on delete cascade,
  section_id text,
  ordinal integer not null,
  heading text,
  content text not null,
  char_start integer not null default 0,
  char_end integer not null default 0,
  token_estimate integer not null default 0,
  embedding_json text,
  embedding_model text,
  embedding_provider text
);

create virtual table if not exists passage_fts using fts5(
  passage_id unindexed,
  project_id unindexed,
  document_id unindexed,
  source_id unindexed,
  title,
  content
);

create table if not exists selections (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text,
  document_id text not null references documents(id) on delete cascade,
  passage_id text,
  selected_text text not null,
  context_before text not null default '',
  context_after text not null default '',
  char_start integer,
  char_end integer,
  page_number integer,
  anchor_json text not null default '{}',
  created_at text not null,
  updated_at text not null default ''
);

create table if not exists highlights (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text not null references selections(id) on delete cascade,
  color text not null default 'gold',
  note text,
  created_at text not null
);

create table if not exists annotations (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  body text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists notes (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  title text not null,
  content text not null default '',
  body text not null,
  format text not null default 'markdown',
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists concepts (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  label text not null,
  description text,
  aliases_json text not null default '[]',
  created_at text not null
);

create table if not exists entities (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  label text not null,
  entity_type text not null default 'unknown',
  metadata_json text not null default '{}',
  created_at text not null
);

create table if not exists claims (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  artifact_id text,
  source_id text,
  claim_text text not null,
  support_status text not null default 'needs_verification',
  trust_label text not null default 'model_inference',
  confidence real not null default 0.5,
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists relationships (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  subject_id text not null,
  object_id text not null,
  relation_type text not null,
  evidence_json text not null default '{}',
  confidence real not null default 0.5,
  created_at text not null
);

create table if not exists citations (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  claim_id text,
  source_id text not null references sources(id) on delete cascade,
  passage_id text,
  selection_id text,
  artifact_id text,
  citation_text text not null,
  metadata_json text not null default '{}',
  created_at text not null
);

create table if not exists artifacts (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  type text not null,
  title text not null,
  content text not null,
  current_version integer not null default 1,
  metadata_json text not null default '{}',
  trust_summary_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists artifact_versions (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  artifact_id text not null references artifacts(id) on delete cascade,
  version_number integer not null,
  content text not null,
  prompt_json text not null default '{}',
  provider_json text not null default '{}',
  source_coverage_json text not null default '{}',
  created_at text not null
);

create table if not exists explanation_variants (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  depth_mode text not null,
  content text not null,
  model_provider text not null,
  model_name text not null,
  source_coverage_json text not null default '{}',
  created_at text not null
);

create table if not exists tasks (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  status text not null default 'open',
  source_ref_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists agent_runs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  goal text not null,
  autonomy_level text not null,
  status text not null,
  budget_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists agent_steps (
  id text primary key,
  run_id text not null references agent_runs(id) on delete cascade,
  role text not null,
  status text not null,
  input_json text not null default '{}',
  output_json text not null default '{}',
  created_at text not null,
  updated_at text not null default '',
  completed_at text
);

create table if not exists review_items (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  item_type text not null,
  ref_id text,
  status text not null default 'queued',
  due_at text,
  scheduling_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists evidence_reviews (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  question text not null,
  criteria_json text not null default '[]',
  status text not null default 'setup',
  synthesis_artifact_id text,
  created_at text not null,
  updated_at text not null
);

create table if not exists graph_nodes (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  label text not null,
  ref_id text,
  confidence real not null default 0.5,
  metadata_json text not null default '{}',
  created_at text not null
);

create table if not exists graph_edges (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_node_id text not null references graph_nodes(id) on delete cascade,
  target_node_id text not null references graph_nodes(id) on delete cascade,
  kind text not null,
  weight real not null default 1,
  evidence_json text not null default '{}',
  created_at text not null
);

create table if not exists canvas_boards (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists canvas_items (
  id text primary key,
  board_id text not null references canvas_boards(id) on delete cascade,
  ref_kind text not null,
  ref_id text,
  x real not null default 0,
  y real not null default 0,
  w real not null default 320,
  h real not null default 180,
  metadata_json text not null default '{}'
);

create table if not exists flashcards (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_ref_json text not null default '{}',
  front text not null,
  back text not null,
  scheduling_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists quiz_items (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  question text not null,
  answer_json text not null default '{}',
  source_ref_json text not null default '{}',
  created_at text not null
);

create table if not exists audio_overviews (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  script text not null,
  audio_path text,
  provider_json text not null default '{}',
  created_at text not null
);

create table if not exists markups (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  target_kind text not null,
  target_id text,
  markup_type text not null default 'note',
  selected_text text,
  body text not null default '',
  color text not null default 'gold',
  anchor_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists export_jobs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  format text not null,
  status text not null default 'queued',
  output_path text,
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists provider_settings (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  provider text not null,
  capability text not null,
  enabled integer not null default 1,
  settings_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists quality_sources (
  id text primary key,
  name text not null,
  url text not null,
  category text not null default 'General',
  access_type text not null default 'reference',
  notes text not null default '',
  enabled integer not null default 1,
  created_at text not null,
  updated_at text not null
);

create table if not exists plugin_installs (
  id text primary key,
  name text not null,
  version text not null,
  enabled integer not null default 1,
  permissions_json text not null default '[]',
  capabilities_json text not null default '[]',
  manifest_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists chat_messages (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  role text not null,
  content text not null,
  grounding_json text not null default '{}',
  source_ids_json text not null default '[]',
  created_at text not null
);

create table if not exists locator_runs (
  id text primary key,
  project_id text references projects(id) on delete cascade,
  query text not null,
  mode text not null default 'omni_locator',
  intent text not null default 'general',
  status text not null default 'completed',
  result_count integer not null default 0,
  request_json text not null default '{}',
  diagnostics_json text not null default '{}',
  warnings_json text not null default '[]',
  created_at text not null
);

create table if not exists locator_results (
  id text primary key,
  run_id text not null references locator_runs(id) on delete cascade,
  ordinal integer not null default 0,
  title text not null,
  uri text,
  url text,
  canonical_url text,
  snippet text not null default '',
  source_type text not null default 'web',
  provider text not null,
  confidence real not null default 0,
  recommended_handler text not null default 'local_ingest',
  locator_hints_json text not null default '{}',
  security_tags_json text not null default '[]',
  risk_tags_json text not null default '[]',
  fetch_candidate integer not null default 0,
  access_performed integer not null default 0,
  local_refs_json text not null default '{}',
  created_at text not null
);

create table if not exists retrieval_configs (
  project_id text primary key references projects(id) on delete cascade,
  config_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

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

create table if not exists retrieval_audits (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  query text not null,
  source_scope_json text not null default '{}',
  retrieval_config_json text not null default '{}',
  retrieved_passages_json text not null default '[]',
  provider_json text not null default '{}',
  reason text not null default '',
  created_at text not null
);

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

create table if not exists graph_snapshots (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  label text not null,
  nodes_json text not null,
  edges_json text not null,
  created_at text not null
);
create index if not exists idx_graph_snapshots_project on graph_snapshots(project_id, created_at desc);

create table if not exists locator_watchlists (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  name text not null,
  query text not null,
  mode text not null,
  intent text not null,
  source_mode text not null default 'web',
  provider_classes_json text not null default '[]',
  source_ids_json text not null default '[]',
  authorized_scope_json text not null default '{}',
  enabled integer not null default 1,
  interval_minutes integer not null default 60,
  standing_egress_approval integer not null default 0,
  auto_ingest integer not null default 0,
  last_run_at text,
  last_run_id text references locator_runs(id) on delete set null,
  created_at text not null,
  updated_at text not null
);

create table if not exists locator_watchlist_hits (
  id text primary key,
  watchlist_id text not null references locator_watchlists(id) on delete cascade,
  run_id text not null references locator_runs(id) on delete cascade,
  result_key text not null,
  title text not null,
  url text,
  canonical_url text,
  source_type text not null,
  provider text not null,
  confidence real not null default 0,
  first_seen_at text not null,
  last_seen_at text not null,
  seen_count integer not null default 1,
  latest_result_json text not null default '{}'
);

create unique index if not exists idx_locator_watchlist_hits_unique
  on locator_watchlist_hits (watchlist_id, result_key);

create table if not exists locator_watchlist_events (
  id text primary key,
  watchlist_id text not null references locator_watchlists(id) on delete cascade,
  run_id text not null references locator_runs(id) on delete cascade,
  event_type text not null,
  result_key text not null,
  payload_json text not null default '{}',
  created_at text not null
);

create table if not exists research_lines (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  goal text not null default '',
  status text not null default 'active',
  budget_json text not null default '{}',
  metadata_json text not null default '{}',
  epistemic_object_id text,
  created_at text not null,
  updated_at text not null
);

create index if not exists idx_research_lines_project on research_lines(project_id, updated_at desc);
create index if not exists idx_research_lines_epistemic_object on research_lines(epistemic_object_id);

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

create table if not exists project_rooms (
  project_id text primary key references projects(id) on delete cascade,
  created_at text not null
);

create table if not exists room_turns (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  line_id text references research_lines(id) on delete cascade,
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

create index if not exists idx_room_turns_line on room_turns(line_id, created_at);

create table if not exists room_turn_links (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  from_turn_id text not null references room_turns(id) on delete cascade,
  to_turn_id text not null references room_turns(id) on delete cascade,
  relation text not null check (relation in ('fault', 'confirmation', 'reproduce', 'supersedes', 'reply')),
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
`;
