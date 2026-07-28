import { obscureAcademicDiscoverySchema } from "../../shared/contracts";
import { getProject } from "./projects";
import { canUseProjectExternalEgress, resolveEgressControl } from "./egress";
import { discoverObscureAcademic, listObscureAcademicTiers } from "./academicObscure";

export async function discoverObscureAcademicSources(input: unknown) {
  const parsed = obscureAcademicDiscoverySchema.parse(input);
  if (!canUseProjectExternalEgress(getProject(parsed.projectId), resolveEgressControl(parsed.egress))) {
    throw new Error("External academic discovery is blocked by the project's egress policy or missing action approval");
  }
  const report = await discoverObscureAcademic(parsed.query, parsed.limit, parsed.tier);
  return { ...report, tiers: listObscureAcademicTiers() };
}

export { listObscureAcademicTiers };
