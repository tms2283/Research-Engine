import { DiscoveryProviderDiagnostic, DiscoveryResult } from "../../shared/types";

export interface DiscoveryProvider {
  id: string;
  name: string;
  discover: (
    query: string,
    limit: number,
    options?: any
  ) => Promise<DiscoveryResult[] | { results: DiscoveryResult[]; diagnostics?: DiscoveryProviderDiagnostic[] }>;
}

