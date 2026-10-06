export * from "./projects";
export * from "./sources";
export * from "./ingestion";
export * from "./locator";
export * from "./locatorWatchlists";
export * from "./retrieval";
export * from "./artifacts";
export * from "./importExport";
export * from "./plugins";
export * from "./agents";
export * from "./graph";
export * from "./interaction";
export * from "./popCapture";
export * from "./evidence";
export * from "./providers";
export * from "./activity";
export * from "./discovery";
export * from "./egress";
export * from "./audio";
export * from "./workbenchVisuals";
export * from "./publicConfig";
export * from "./sourceDiscovery";
export * from "./obscureDiscovery";
export { listLocatorCapabilities as listLocatorProviders } from "./locator/capabilities";

export { buildLocatorQueryPlan as planLocatorQuery } from "./locator/queryPlanner";
export { buildObsidianVault as exportObsidianVault } from "./vaultBuilder";
export { importProjectFlashcards } from "./learningReview";

// Recon aliases (minimal, only for names that exist in subs to avoid barrel compile errors).
// These provide high-fidelity target names for services.ts while logic is in hub stubs.
export { locateSources, listLocatorRuns } from "./locator";
