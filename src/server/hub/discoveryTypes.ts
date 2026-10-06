import { DiscoveryProviderDiagnostic, DiscoveryResult } from "../../shared/types";

export interface DiscoveryOptions {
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
