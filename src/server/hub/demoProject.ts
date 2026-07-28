import { getDb } from "../db/index";
import { createProject } from "./projects";
import { ingestSource } from "./ingestion";
import { rowProject, Row } from "./common";
import type { Project } from "../../shared/types";

export const DEMO_PROJECT_NAME = "Demo: Research Starter Kit";

const DEMO_SOURCES = [
  {
    title: "Renewable Energy Overview (Demo)",
    content: `Renewable energy comes from naturally replenished sources such as sunlight, wind, rain, tides, waves, and geothermal heat. 
Solar photovoltaic systems convert sunlight directly into electricity. Wind turbines harness kinetic energy from air movement. 
Hydropower remains one of the largest contributors to renewable electricity worldwide. Policy support, declining technology costs, 
and grid integration improvements have accelerated adoption over the past decade. Key challenges include intermittency, storage, 
transmission infrastructure, and equitable access across regions.`
  },
  {
    title: "Evidence-Based Research Methods (Demo)",
    content: `Strong research practice begins with clearly scoped questions, transparent source selection, and reproducible methods. 
Researchers should distinguish primary evidence from secondary summaries, track provenance for every claim, and report uncertainty 
when sources conflict. Literature reviews benefit from systematic inclusion criteria, deduplication, and explicit gap analysis. 
Grounded synthesis tools should cite the passages that support each conclusion and flag unsupported statements for verification.`
  }
];

function countProjectSources(projectId: string): number {
  const db = getDb();
  const row = db.prepare("select count(*) as count from sources where project_id = ?").get(projectId) as { count: number };
  return row.count;
}

export function findLatestDemoProject(): Project | null {
  const db = getDb();
  const row = db.prepare(`
    select * from projects
    where name = ? and archived_at is null
    order by datetime(created_at) desc
    limit 1
  `).get(DEMO_PROJECT_NAME) as Row | undefined;
  return row ? rowProject(row) : null;
}

export async function createDemoProject() {
  const existing = findLatestDemoProject();
  if (existing && countProjectSources(existing.id) >= DEMO_SOURCES.length) {
    return { project: existing, sourceCount: countProjectSources(existing.id), reused: true as const };
  }

  const project = createProject({
    name: DEMO_PROJECT_NAME,
    description: "Sample project with pre-loaded sources to explore Search, Notebook Q&A, Reader, and Outputs.",
    defaultDepth: "student",
    autonomyLevel: "guided",
    egressMode: "local_only"
  });

  for (const source of DEMO_SOURCES) {
    await ingestSource({
      projectId: project.id,
      kind: "text",
      title: source.title,
      content: source.content,
      trustLabel: "primary_source"
    });
  }

  return { project, sourceCount: DEMO_SOURCES.length, reused: false as const };
}
