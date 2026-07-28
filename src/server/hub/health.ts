import { listProjects } from "./projects";
import { engineCapabilities } from "./providers";

export async function health() {
  const projects = await listProjects();
  const status = await engineCapabilities();
  return {
    status: "ok",
    version: "2.0.0",
    projects: projects.length,
    providers: status
  };
}
