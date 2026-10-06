import { discoverSourcesSchema } from "../../shared/contracts";
import { getProject } from "./projects";
import { canUseProjectExternalEgress, resolveEgressControl } from "./egress";
import { discoveryRegistry } from "./discoveryRegistry";

export async function discoverSources(input: unknown) {
  const parsed = discoverSourcesSchema.parse(input);
  if (!canUseProjectExternalEgress(getProject(parsed.projectId), resolveEgressControl(parsed.egress))) {
    return {
      results: [{
        title: `Manual research seed: ${parsed.query}`,
        uri: null,
        description: "External discovery is disabled for this project. Enable configured providers and approve the search, or use the local Search surface.",
        content: `Manual research seed for query: ${parsed.query}`,
        kind: "web",
        trustLabel: "unverified_claim",
        sourceId: "local_seed",
        score: 0.1
      }],
      diagnostics: {
        providers: [],
        coverageGaps: ["provider_egress_blocked"],
        redundantRecordCount: 0,
        uniqueProviderCount: 0,
        selectedProviderCount: 0
      }
    };
  }
  const mode = parsed.sourceMode === "academic" ? "academic" : parsed.sourceMode === "web" ? "web" : "all";
  return discoveryRegistry.discover(mode, parsed.query, parsed.maxResults, {
    sourceIds: parsed.sourceIds,
    perProviderLimit: parsed.perProviderLimit
  });
}
