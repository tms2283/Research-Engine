import type { Artifact, Passage, Project, SelectionRecord, Source } from "../shared/types";
import type { ConceptCard } from "./researchCards";

export interface ObsidianNoteInput {
  id: string;
  project_id?: string;
  projectId?: string;
  selection_id?: string | null;
  selectionId?: string | null;
  title: string;
  body: string;
  format?: string;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
}

export interface ObsidianVaultFile {
  path: string;
  kind: "index" | "source" | "note" | "artifact" | "concept";
  content: string;
  refId?: string;
}

export interface ObsidianVaultPayload {
  vaultVersion: 1;
  projectId: string;
  files: ObsidianVaultFile[];
  manifest: {
    fileCount: number;
    sourceCount: number;
    conceptCount: number;
    noteCount: number;
    artifactCount: number;
    backlinkCount: number;
  };
}

export function buildObsidianVault(input: {
  project: Project;
  sources: Source[];
  passages: Passage[];
  selections: SelectionRecord[];
  notes: ObsidianNoteInput[];
  artifacts: Artifact[];
  concepts?: ConceptCard[];
}): ObsidianVaultPayload {
  const usedPaths = new Set<string>();
  const sourcePaths = new Map<string, string>();
  const conceptPaths = new Map<string, string>();
  const notePaths = new Map<string, string>();
  const artifactPaths = new Map<string, string>();
  const concepts = input.concepts ?? [];

  for (const source of input.sources) {
    sourcePaths.set(source.id, uniquePath(`Sources/${safeFileName(source.title)}.md`, usedPaths));
  }
  for (const concept of concepts) {
    conceptPaths.set(concept.conceptId, uniquePath(`Concepts/${safeFileName(concept.label)}.md`, usedPaths));
  }
  for (const note of input.notes) {
    notePaths.set(note.id, uniquePath(`Notes/${safeFileName(note.title)}.md`, usedPaths));
  }
  for (const artifact of input.artifacts) {
    artifactPaths.set(artifact.id, uniquePath(`Artifacts/${safeFileName(artifact.title)}.md`, usedPaths));
  }

  const files: ObsidianVaultFile[] = [{
    path: uniquePath("README.md", usedPaths),
    kind: "index",
    refId: input.project.id,
    content: projectIndex(input.project, input.sources, concepts, input.notes, input.artifacts, sourcePaths, conceptPaths, notePaths, artifactPaths)
  }];

  for (const source of input.sources) {
    files.push({
      path: sourcePaths.get(source.id)!,
      kind: "source",
      refId: source.id,
      content: sourceMarkdown(source, input.passages.filter((passage) => passage.sourceId === source.id))
    });
  }

  for (const note of input.notes) {
    files.push({
      path: notePaths.get(note.id)!,
      kind: "note",
      refId: note.id,
      content: noteMarkdown(note, input.selections, input.sources, sourcePaths)
    });
  }

  for (const concept of concepts) {
    files.push({
      path: conceptPaths.get(concept.conceptId)!,
      kind: "concept",
      refId: concept.conceptId,
      content: conceptMarkdown(concept, input.sources, sourcePaths)
    });
  }

  for (const artifact of input.artifacts) {
    files.push({
      path: artifactPaths.get(artifact.id)!,
      kind: "artifact",
      refId: artifact.id,
      content: artifactMarkdown(artifact)
    });
  }

  return {
    vaultVersion: 1,
    projectId: input.project.id,
    files,
    manifest: {
      fileCount: files.length,
      sourceCount: input.sources.length,
      conceptCount: concepts.length,
      noteCount: input.notes.length,
      artifactCount: input.artifacts.length,
      backlinkCount: files.reduce((count, file) => count + (file.content.match(/\[\[/g) ?? []).length, 0)
    }
  };
}

function projectIndex(
  project: Project,
  sources: Source[],
  concepts: ConceptCard[],
  notes: ObsidianNoteInput[],
  artifacts: Artifact[],
  sourcePaths: Map<string, string>,
  conceptPaths: Map<string, string>,
  notePaths: Map<string, string>,
  artifactPaths: Map<string, string>
) {
  return [
    frontmatter({
      rcc_id: project.id,
      rcc_kind: "project",
      default_depth: project.defaultDepth,
      autonomy_level: project.autonomyLevel,
      created_at: project.createdAt,
      updated_at: project.updatedAt,
      tags: ["rcc/project"]
    }),
    `# ${project.name}`,
    project.description ? `\n${project.description}` : "",
    "\n## Sources",
    sources.length ? sources.map((source) => `- ${obsidianLink(sourcePaths.get(source.id)!, source.title)} - ${source.trustLabel.replace(/_/g, " ")} / ${source.status}`).join("\n") : "- No sources exported yet.",
    "\n## Concepts",
    concepts.length ? concepts.map((concept) => `- ${obsidianLink(conceptPaths.get(concept.conceptId)!, concept.label)} - ${concept.sourceRefs.length} sources / ${concept.passageRefs.length} passages`).join("\n") : "- No concepts exported yet.",
    "\n## Notes",
    notes.length ? notes.map((note) => `- ${obsidianLink(notePaths.get(note.id)!, note.title)}`).join("\n") : "- No notes exported yet.",
    artifacts.length ? `\n## Artifacts\n${artifacts.map((artifact) => `- ${obsidianLink(artifactPaths.get(artifact.id)!, artifact.title)} - ${artifact.type}`).join("\n")}` : ""
  ].filter(Boolean).join("\n");
}

function conceptMarkdown(concept: ConceptCard, sources: Source[], sourcePaths: Map<string, string>) {
  const linkedSources = concept.sourceRefs
    .map((sourceRef) => sources.find((source) => source.id === sourceRef))
    .filter((source): source is Source => Boolean(source));
  return [
    frontmatter({
      rcc_id: concept.conceptId,
      rcc_kind: "concept",
      source_count: String(concept.sourceRefs.length),
      passage_count: String(concept.passageRefs.length),
      weight: String(concept.weight),
      tags: ["rcc/concept"]
    }),
    `# ${concept.label}`,
    "\n## Evidence Sources",
    linkedSources.length ? linkedSources.map((source) => `- ${obsidianLink(sourcePaths.get(source.id)!, source.title)}`).join("\n") : "- No linked sources exported.",
    "\n## Passage Refs",
    concept.passageRefs.length ? concept.passageRefs.map((passageRef) => `- ${passageRef}`).join("\n") : "- No linked passages exported."
  ].join("\n");
}

function sourceMarkdown(source: Source, passages: Passage[]) {
  return [
    frontmatter({
      rcc_id: source.id,
      rcc_kind: "source",
      project_id: source.projectId,
      source_kind: source.kind,
      trust_label: source.trustLabel,
      status: source.status,
      uri: source.uri,
      tags: ["rcc/source", `rcc/${source.trustLabel.replace(/_/g, "-")}`]
    }),
    `# ${source.title}`,
    source.uri ? `\nURI: ${source.uri}` : "",
    source.summary ? `\n## Summary\n\n${source.summary}` : "",
    "\n## Passages",
    passages.length ? passages.map((passage) => passageMarkdown(passage)).join("\n\n") : "No passages were exported for this source."
  ].filter(Boolean).join("\n");
}

function passageMarkdown(passage: Passage) {
  return [
    `### ${passage.heading || `Passage ${passage.ordinal + 1}`}`,
    `- passage_id: ${passage.id}`,
    `- token_estimate: ${passage.tokenEstimate}`,
    "",
    blockquote(passage.content)
  ].join("\n");
}

function noteMarkdown(
  note: ObsidianNoteInput,
  selections: SelectionRecord[],
  sources: Source[],
  sourcePaths: Map<string, string>
) {
  const selectionId = note.selectionId ?? note.selection_id ?? null;
  const selection = selectionId ? selections.find((item) => item.id === selectionId) : undefined;
  const source = selection?.sourceId ? sources.find((item) => item.id === selection.sourceId) : undefined;
  const sourceLink = source ? obsidianLink(sourcePaths.get(source.id)!, source.title) : "";

  return [
    frontmatter({
      rcc_id: note.id,
      rcc_kind: "note",
      project_id: note.projectId ?? note.project_id ?? "",
      selection_id: selectionId,
      format: note.format || "markdown",
      created_at: note.createdAt ?? note.created_at ?? "",
      updated_at: note.updatedAt ?? note.updated_at ?? "",
      tags: ["rcc/note"]
    }),
    `# ${note.title}`,
    sourceLink ? `\nSource: ${sourceLink}` : "",
    selection ? `\n## Selection\n\n${blockquote(selection.selectedText)}` : "",
    "\n## Note",
    note.body
  ].filter(Boolean).join("\n");
}

function artifactMarkdown(artifact: Artifact) {
  return [
    frontmatter({
      rcc_id: artifact.id,
      rcc_kind: "artifact",
      project_id: artifact.projectId,
      artifact_type: artifact.type,
      created_at: artifact.createdAt,
      updated_at: artifact.updatedAt,
      tags: ["rcc/artifact"]
    }),
    artifact.content
  ].join("\n");
}

function frontmatter(fields: Record<string, string | string[] | null | undefined>) {
  const lines = ["---"];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      for (const item of value) lines.push(`  - ${yamlScalar(item)}`);
    } else {
      lines.push(`${key}: ${yamlScalar(value)}`);
    }
  }
  lines.push("---");
  return lines.join("\n");
}

function obsidianLink(path: string, label: string) {
  return `[[${path.replace(/\.md$/i, "")}|${label.replace(/\|/g, "/")}]]`;
}

function blockquote(value: string) {
  return value.split(/\r?\n/).map((line) => `> ${line}`).join("\n");
}

function uniquePath(path: string, usedPaths: Set<string>) {
  if (!usedPaths.has(path)) {
    usedPaths.add(path);
    return path;
  }
  const extension = path.match(/\.[^.]+$/)?.[0] ?? "";
  const stem = extension ? path.slice(0, -extension.length) : path;
  let suffix = 2;
  while (usedPaths.has(`${stem} ${suffix}${extension}`)) suffix += 1;
  const next = `${stem} ${suffix}${extension}`;
  usedPaths.add(next);
  return next;
}

function safeFileName(value: string) {
  const cleaned = value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || "Untitled";
}

function yamlScalar(value: string) {
  return /^[a-zA-Z0-9_./:@-]+$/.test(value) ? value : JSON.stringify(value);
}
