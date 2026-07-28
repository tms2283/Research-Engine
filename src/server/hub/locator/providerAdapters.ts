import { DiscoveryResult, LocateResponse, LocatorProviderClass, LocatorQueryVariant } from "../../../shared/types";
import { discoveryRegistry } from "../discoveryRegistry";
import { getDb } from "../../db/index";
import { runExternalToolAdapterClass, ExternalToolAdapterContext, ExternalToolAdapterClassRun } from "./externalToolAdapters";
import { runPublicApiAdapterClass } from "./publicApiAdapters";

export interface ExternalLocatorAdapterContext {
  projectId: string;
  maxResults: number;
  authorizedScope?: {
    domains?: string[];
  };
  providerClasses?: LocatorProviderClass[];
}

export async function runExternalLocatorAdapters(
  queryPlan: { variants: LocatorQueryVariant[] },
  context: ExternalLocatorAdapterContext
): Promise<ExternalToolAdapterClassRun[]> {
  const fallbackClasses: LocatorProviderClass[] = ["web_search", "academic_metadata", "public_records", "low_visibility_index"];
  const rawClasses = context.providerClasses || (typeof discoveryRegistry.allClasses === 'function' ? discoveryRegistry.allClasses() : fallbackClasses);
  const providerClasses = Array.isArray(rawClasses) ? rawClasses : fallbackClasses;
  
  const externalClasses = providerClasses.filter((pc) => typeof pc === 'string' && pc !== "local_index");
  const results: ExternalToolAdapterClassRun[] = [];

  for (const pc of externalClasses) {
    const providerClass = pc as LocatorProviderClass;
    const classVariants = queryPlan.variants.filter((v) => v.providerClass === providerClass);
    if (classVariants.length === 0) continue;

    const externalToolRun = await runExternalToolAdapterClass(providerClass, classVariants, {
      projectId: context.projectId,
      maxResults: context.maxResults,
      authorizedScope: context.authorizedScope
    });
    if (externalToolRun?.attempted) {
      results.push(externalToolRun);
      continue;
    }

    const publicApiRun = await runPublicApiAdapterClass(providerClass, classVariants, {
      projectId: context.projectId,
      maxResults: context.maxResults,
      authorizedScope: context.authorizedScope
    });
    if (publicApiRun?.attempted) {
      results.push(publicApiRun);
    }
  }

  return results;
}
