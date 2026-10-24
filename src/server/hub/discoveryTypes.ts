import { DiscoveryProviderDiagnostic, DiscoveryResult } from "../../shared/types";

export interface DiscoveryOptions {
  /** Registry adapter IDs to invoke; sourceIds still scopes index IDs within an aggregate adapter. */
  providerIds?: string[];
  sourceIds?: string[];
  perProviderLimit?: number;
}

export interface DiscoveryProvider {
  id: string;
  name: string;
  discover: (
    query: string,
    limit: number,
    options?: DiscoveryOptions
  ) => Promise<DiscoveryResult[] | { results: DiscoveryResult[]; diagnostics?: DiscoveryProviderDiagnostic[] }>;
}
