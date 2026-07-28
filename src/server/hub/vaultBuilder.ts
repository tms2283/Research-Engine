import { Project, Source, NoteRecord, Artifact, Passage, ProjectBundle } from "../../shared/types";
import { getDb } from "../db/index";
// Last updated: 2026-06-10 23:45


interface VaultFile {
  path: string;
  content: string;
}

export interface ObsidianVault {
  vaultVersion: 1;
  files: VaultFile[];
}

export async function buildObsidianVault(projectIdOrBundle: string | Partial<ProjectBundle>): Promise<ObsidianVault> {
  let project: Project;
  let sources: Source[];
  let documents: any[];
  let passages: Passage[];
  let notes: NoteRecord[];
  let artifacts: Artifact[];

  if (typeof projectIdOrBundle === "string") {
    const db = getDb();
    const projectId = projectIdOrBundle;
    project = db.prepare("select * from projects where id = ?").get(projectId) as any;
    if (!project) throw new Error("Project not found");

    sources = db.prepare("select * from sources where project_id = ?").all(projectId) as any[];
    documents = db.prepare("select * from documents where project_id = ?").all(projectId) as any[];
    passages = db.prepare("select * from passages where project_id = ?").all(projectId) as any[];
    notes = db.prepare("select * from notes where project_id = ?").all(projectId) as any[];
    artifacts = db.prepare("select * from artifacts where project_id = ?").all(projectId) as any[];
  } else {
    project = projectIdOrBundle.project!;
    sources = projectIdOrBundle.sources || [];
    documents = projectIdOrBundle.documents || [];
    passages = projectIdOrBundle.passages || [];
    notes = projectIdOrBundle.notes || [];
    artifacts = projectIdOrBundle.artifacts || [];
  }

  // Map IDs to paths
  const sourcePaths = new Map<string, string>();
  const notePaths = new Map<string, string>();
  const artifactPaths = new Map<string, string>();

  const files: VaultFile[] = [];

  // Helper to normalize filename
  const sanitize = (name: string) => name.replace(/[^a-z0-9]/gi, " ").trim().substring(0, 80);

  // 1. Project Index
  const projectPath = "README.md";
  
  // 2. Sources
  for (const s of sources) {
    const filename = `Sources/${sanitize(s.title)}.md`;
    sourcePaths.set(s.id, filename);
  }

  // 3. Notes
  for (const n of notes) {
    const filename = `Notes/${sanitize(n.title)}.md`;
    notePaths.set(n.id, filename);
  }

  // 4. Artifacts
  for (const a of artifacts) {
    const filename = `Artifacts/${sanitize(a.title)}.md`;
    artifactPaths.set(a.id, filename);
  }

  // Generate contents
  files.push({
    path: projectPath,
    content: projectIndex(project, sources, notes, artifacts, sourcePaths, notePaths, artifactPaths)
  });

  for (const s of sources) {
    const sDoc = documents.find(d => d.sourceId === s.id || d.source_id === s.id);
    const sPassages = passages.filter(p => p.sourceId === s.id);
    files.push({
      path: sourcePaths.get(s.id)!,
      content: sourceMarkdown(s, sDoc, sPassages)
    });
  }

  for (const n of notes) {
    files.push({
      path: notePaths.get(n.id)!,
      content: noteMarkdown(n)
    });
  }

  for (const a of artifacts) {
    files.push({
      path: artifactPaths.get(a.id)!,
      content: artifactMarkdown(a)
    });
  }

  return { vaultVersion: 1, files };
}

function obsidianLink(path: string, label: string) {
  const name = path.endsWith(".md") ? path.substring(0, path.length - 3) : path;
  return `[[${name}|${label}]]`;
}

function frontmatter(data: Record<string, any>) {
  return `---\n${Object.entries(data).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n")}\n---`;
}

function projectIndex(
  project: any,
  sources: any[],
  notes: any[],
  artifacts: any[],
  sourcePaths: Map<string, string>,
  notePaths: Map<string, string>,
  artifactPaths: Map<string, string>
) {
  return [
    frontmatter({
      rcc_id: project.id,
      rcc_kind: "project",
      tags: ["rcc/project"]
    }),
    `# ${project.name}`,
    project.description ? `\n${project.description}` : "",
    "\n## Sources",
    sources.length ? sources.map((source) => `- ${obsidianLink(sourcePaths.get(source.id) || "", source.title)}`).join("\n") : "- No sources exported yet.",
    "\n## Notes",
    notes.length ? notes.map((note) => `- ${obsidianLink(notePaths.get(note.id) || "", note.title)}`).join("\n") : "- No notes exported yet.",
    "\n## Artifacts",
    artifacts.length ? artifacts.map((artifact) => `- ${obsidianLink(artifactPaths.get(artifact.id) || "", artifact.title)}`).join("\n") : "- No artifacts exported yet."
  ].filter(Boolean).join("\n");
}

function sourceMarkdown(source: any, document: any, passages: any[]) {
  return [
    frontmatter({
      rcc_id: source.id,
      rcc_kind: "source",
      uri: source.uri,
      tags: ["rcc/source"]
    }),
    `# ${source.title}`,
    source.summary ? `\n> ${source.summary}` : "",
    "\n## Content",
    passages.map(p => p.content).join("\n\n")
  ].join("\n");
}

function noteMarkdown(note: any) {
  return [
    frontmatter({
      rcc_id: note.id,
      rcc_kind: "note",
      tags: ["rcc/note"]
    }),
    `# ${note.title}`,
    `\n${note.body || note.content}`
  ].join("\n");
}

function artifactMarkdown(artifact: any) {
  return [
    frontmatter({
      rcc_id: artifact.id,
      rcc_kind: "artifact",
      type: artifact.type,
      tags: ["rcc/artifact"]
    }),
    `# ${artifact.title}`,
    `\n${artifact.content}`
  ].join("\n");
}
