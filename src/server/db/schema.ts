export const SCHEMA_SQL = `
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
  created_at text not null,
  updated_at text not null
);

create table if not exists sources (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  title text not null,
  uri text,
  trust_label text not null default 'unverified_claim',
  status text not null default 'queued',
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
  raw_path text,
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
  embedding_json text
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
  created_at text not null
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
  body text not null,
  format text not null default 'markdown',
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
  source_id text not null references sources(id) on delete cascade,
  passage_id text,
  selection_id text,
  artifact_id text,
  citation_text text not null,
  created_at text not null
);

create table if not exists artifacts (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  type text not null,
  title text not null,
  content text not null,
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
`;
