import { useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Database,
  ExternalLink,
  History,
  Plus,
  Search,
  Shield,
  Sparkles,
  Telescope,
  Upload
} from "lucide-react";
import { api, type ObscureAcademicDiscoveryPayload } from "../api";
import { readFileForIngest } from "../utils/appUtils";
import type {
  LocateMode,
  LocateRecommendedHandler,
  LocateResult,
  LocateResponse,
  ProjectSnapshot,
  TrustLabel
} from "../../shared/types";

interface SearchSurfaceProps {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  sourceIds: string[];
  onToggleSource?: (id: string) => void;
  onIngested?: (documentId: string) => void | Promise<void>;
  onGenerated?: () => void | Promise<void>;
  onChanged?: () => void | Promise<void>;
  onOpenOutputs?: () => void;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
  onOpenSettings?: () => void;
}

const HANDLER_LABELS: Record<LocateRecommendedHandler, string> = {
  local_ingest: "Ingest here",
  omni_dl: "Send to OmniDL",
  manual_review: "Review first",
  locator_only: "Pointer only"
};

const HANDLER_STYLES: Record<LocateRecommendedHandler, string> = {
  local_ingest: "handler-ingest",
  omni_dl: "handler-omni",
  manual_review: "handler-review",
  locator_only: "handler-pointer"
};

const TRUST_OPTIONS: Array<{ value: TrustLabel | "all"; label: string }> = [
  { value: "all", label: "All trust levels" },
  { value: "primary_source", label: "Primary sources" },
  { value: "web_secondary", label: "Web secondary" },
  { value: "derived_summary", label: "Derived summaries" },
  { value: "unverified_claim", label: "Unverified" }
];

const OBSCURE_TIERS = [
  { id: "general_obscure", label: "General obscure" },
  { id: "preprint", label: "Obscure preprints" },
  { id: "dissertation", label: "Dissertations" },
  { id: "niche_theory", label: "Niche theories" },
  { id: "forgotten", label: "Forgotten research" }
] as const;

type DiscoveryPanel = "standard" | "obscure";

function resultKey(result: LocateResult, index: number) {
  return `${result.provider}-${result.uri ?? result.title}-${index}`;
}

export default function SearchSurface({
  projectId,
  snapshot,
  onIngested,
  onChanged,
  onError,
  onNotice,
  onOpenSettings
}: SearchSurfaceProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<LocateMode>("omni_locator");
  const [trustFilter, setTrustFilter] = useState<TrustLabel | "all">("all");
  const [includeLocal, setIncludeLocal] = useState(true);
  const [includeExternal, setIncludeExternal] = useState(snapshot?.project.egressMode !== "local_only");
  const [busy, setBusy] = useState(false);
  const [searchResults, setSearchResults] = useState<LocateResult[]>([]);
  const [diagnostics, setDiagnostics] = useState<LocateResponse["diagnostics"] | null>(null);
  const [searchWarnings, setSearchWarnings] = useState<string[]>([]);
  const [runHistory, setRunHistory] = useState<Array<{ id: string; query: string; createdAt: string; resultCount: number }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [discoveryPanel, setDiscoveryPanel] = useState<DiscoveryPanel>("standard");
  const [obscureTier, setObscureTier] = useState<(typeof OBSCURE_TIERS)[number]["id"]>("general_obscure");
  const [obscureResults, setObscureResults] = useState<ObscureAcademicDiscoveryPayload["results"]>([]);
  const [obscureDiagnostics, setObscureDiagnostics] = useState<ObscureAcademicDiscoveryPayload["diagnostics"] | null>(null);
  const [externalProviders, setExternalProviders] = useState<{ exa?: boolean; tavily?: boolean }>({});
  const [firstSourceUrl, setFirstSourceUrl] = useState("");

  const hasSources = (snapshot?.sources.length ?? 0) > 0;
  const localLibraryOnly = includeLocal && !includeExternal;
  const libraryLocked = !hasSources && snapshot?.project.egressMode === "local_only";
  const exaConfigured = Boolean(externalProviders.exa);

  useEffect(() => {
    void loadHistory();
  }, [projectId]);

  useEffect(() => {
    if (snapshot?.project.egressMode === "local_only") setIncludeExternal(false);
  }, [snapshot?.project.egressMode]);

  useEffect(() => {
    void api.providerStatus()
      .then((status) => setExternalProviders({
        exa: status.exa?.configured,
        tavily: status.tavily?.configured
      }))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    function onFocusSearch() {
      searchInputRef.current?.focus();
    }
    window.addEventListener("rcc:focus-search", onFocusSearch);
    return () => window.removeEventListener("rcc:focus-search", onFocusSearch);
  }, []);

  async function loadHistory() {
    try {
      const data = await api.listLocatorRuns(projectId);
      setRunHistory(
        (data.runs ?? []).slice(0, 8).map((run: any) => ({
          id: run.id,
          query: run.query,
          createdAt: run.createdAt,
          resultCount: run.resultCount ?? 0
        }))
      );
    } catch {
      // non-blocking
    }
  }

  const filteredResults = useMemo(() => {
    let results = trustFilter === "all" ? searchResults : searchResults.filter((result) => result.locatorHints.trustLabel === trustFilter);
    results = [...results].sort((a, b) => {
      const aLocal = a.locatorHints.providerClass === "local_index" || a.recommendedHandler === "locator_only" ? 1 : 0;
      const bLocal = b.locatorHints.providerClass === "local_index" || b.recommendedHandler === "locator_only" ? 1 : 0;
      if (aLocal !== bLocal) return bLocal - aLocal;
      return (b.confidence ?? 0) - (a.confidence ?? 0);
    });
    return results;
  }, [searchResults, trustFilter]);

  const manualSeedOnly = filteredResults.length > 0 && filteredResults.every(
    (result) => result.title.startsWith("Manual research seed:") || result.locatorHints.strategyId === "manual_seed"
  );

  async function runObscureDiscovery(searchQuery?: string) {
    const q = (searchQuery ?? query).trim();
    if (!q) return;
    setQuery(q);
    setBusy(true);
    setDiscoveryPanel("obscure");
    try {
      const response = await api.discoverObscureAcademic({
        projectId,
        query: q,
        tier: obscureTier,
        limit: 12,
        egress: {
          approved: snapshot?.project.egressMode !== "local_only",
          redaction: "mask_sensitive"
        }
      });
      setObscureResults(response.results);
      setObscureDiagnostics(response.diagnostics);
      onNotice?.(`Found ${response.results.length} obscure academic result${response.results.length === 1 ? "" : "s"}`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Obscure academic search failed");
    } finally {
      setBusy(false);
    }
  }

  async function ingestObscureResult(result: ObscureAcademicDiscoveryPayload["results"][number]) {
    if (!result.uri) {
      onError?.("No URI available for this academic result");
      return;
    }
    setBusy(true);
    try {
      const res = await api.ingestSource({
        projectId,
        kind: "web",
        title: result.title,
        uri: result.uri,
        trustLabel: "primary_source",
        metadata: {
          obscureScore: result.obscureScore,
          obscureTier: result.obscureTier,
          sourceId: result.sourceId,
          obscureSignals: result.obscureSignals
        }
      });
      if (onIngested) await onIngested(res.document.id);
      if (onChanged) await onChanged();
      onNotice?.(`Added obscure source "${result.title}"`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Ingestion failed");
    } finally {
      setBusy(false);
    }
  }

  async function ingestFirstUrl() {
    const url = firstSourceUrl.trim();
    if (!url) return;
    setBusy(true);
    try {
      const res = await api.ingestSource({
        projectId,
        kind: "web",
        title: url,
        uri: url,
        trustLabel: "web_secondary"
      });
      if (onIngested) await onIngested(res.document.id);
      if (onChanged) await onChanged();
      setFirstSourceUrl("");
      onNotice?.("Source added from the link. You can ask about it in Notebook.");
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not add that link");
    } finally {
      setBusy(false);
    }
  }

  async function ingestFirstFile(file: File) {
    setBusy(true);
    try {
      const { kind, content } = await readFileForIngest(file);
      const res = await api.ingestSource({
        projectId,
        kind,
        title: file.name,
        content,
        trustLabel: "user_note",
        metadata: kind === "image" ? { deferOcr: true } : undefined
      });
      if (onIngested) await onIngested(res.document.id);
      if (onChanged) await onChanged();
      onNotice?.(`Added "${file.name}". You can ask about it in Notebook.`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not add that file");
    } finally {
      setBusy(false);
    }
  }

  async function runDiscovery(searchQuery?: string) {
    const q = (searchQuery ?? query).trim();
    if (!q) return;
    setQuery(q);
    setBusy(true);
    setDiscoveryPanel("standard");
    try {
      const response = await api.locateSources({
        projectId,
        query: q,
        mode,
        intent: "general",
        sourceMode: "all",
        maxResults: 12,
        includeLocal,
        includeExternal,
        egress: {
          approved: includeExternal && snapshot?.project.egressMode !== "local_only",
          redaction: "mask_sensitive"
        }
      });
      setSearchResults(response.results);
      setDiagnostics(response.diagnostics);
      setSearchWarnings(response.warnings ?? []);
      await loadHistory();
      if (response.results.length === 0) {
        onNotice?.("Search completed — no matches. Try a broader query or different mode.");
      } else if (response.results.every((r) => r.title.startsWith("Manual research seed:"))) {
        onNotice?.("No external or local matches — saved a manual research seed you can add to your project.");
      } else if (!includeExternal && response.results.length > 0) {
        onNotice?.(`Found ${response.results.length} result${response.results.length === 1 ? "" : "s"} in your local library.`);
      } else {
        onNotice?.(`Found ${response.results.length} result${response.results.length === 1 ? "" : "s"}`);
      }
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleIngest(result: LocateResult) {
    if (result.recommendedHandler === "manual_review") {
      onError?.("This result needs manual review before ingest. Check risk tags first.");
      return;
    }
    if (result.recommendedHandler === "omni_dl") {
      onError?.("This target is better handled by OmniDL. Use the OmniDL handoff button.");
      return;
    }
    if (result.recommendedHandler === "locator_only" && result.localRefs?.documentId) {
      if (onIngested) await onIngested(result.localRefs.documentId);
      onNotice?.("Opened existing local document");
      return;
    }
    setBusy(true);
    try {
      const res = await api.ingestSource({
        projectId,
        kind: result.sourceType === "pdf" ? "pdf" : "web",
        title: result.title,
        uri: result.uri || result.url || undefined,
        trustLabel: result.locatorHints.trustLabel ?? "web_secondary",
        metadata: {
          ...result.metadata,
          provider: result.provider,
          snippet: result.snippet,
          recommendedHandler: result.recommendedHandler
        }
      });
      if (onIngested) await onIngested(res.document.id);
      if (onChanged) await onChanged();
      onNotice?.(`Added "${result.title}" to your project`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Ingestion failed");
    } finally {
      setBusy(false);
    }
  }

  async function omnidlIngest(result: LocateResult) {
    const url = result.url ?? result.uri;
    if (!url) {
      onError?.("No URL available for OmniDL ingest");
      return;
    }
    setBusy(true);
    try {
      const res = await api.acquire({
        projectId,
        url,
        titleHint: result.title,
        reason: "locator_recommended",
        ingestOnSuccess: true
      });
      if (res.status !== "ingested") {
        onError?.(res.message);
        return;
      }
      if (res.documentId && onIngested) await onIngested(res.documentId);
      if (onChanged) await onChanged();
      onNotice?.(res.message);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "OmniDL ingest failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyOmniDLHandoff(result: LocateResult) {
    const payload = {
      recommendedHandler: result.recommendedHandler,
      title: result.title,
      url: result.url ?? result.uri,
      canonicalUrl: result.canonicalUrl,
      provider: result.provider,
      sourceType: result.sourceType,
      securityTags: result.securityTags,
      riskTags: result.riskTags,
      metadata: result.metadata
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      onNotice?.("OmniDL handoff JSON copied to clipboard");
    } catch {
      onError?.("Could not copy to clipboard");
    }
  }

  function openResult(result: LocateResult) {
    const url = result.url ?? result.uri;
    if (!url) {
      onError?.("No URL available for this result");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="search-surface flex flex-col h-full">
      <div className="search-header">
        <div className="surface-toolbar">
          <div>
            <div className="eyebrow">Discovery</div>
            <h1>Search &amp; Locate</h1>
            <p>
              {libraryLocked
                ? "Question chat still checks current public sources with a sanitized query. Project source discovery and ingestion follow your egress settings."
                : <>Find web, academic, and local sources — then ingest with one click. <span className="chat-hint">Press <kbd>/</kbd> to focus search.</span></>}
            </p>
          </div>
          {!libraryLocked && (
            <button
              type="button"
              className="icon-text-button"
              onClick={() => setShowHistory((v) => !v)}
              aria-expanded={showHistory}
            >
              <History size={16} />
              Recent searches
            </button>
          )}
        </div>

        {!hasSources && (
          <div className="getting-started-banner">
            <Sparkles size={18} />
            <div className="first-source-panel">
              <div>
                <strong>Add a file or a link to start.</strong>
                <p className="chat-hint first-source-hint">
                  {libraryLocked
                    ? "Question chat checks current public sources using only the sanitized question. Adding search results to this project follows its egress settings."
                    : "You can also search below, then add a result to the project."}
                </p>
              </div>
              <div className="quick-url-row">
                <input
                  value={firstSourceUrl}
                  onChange={(event) => setFirstSourceUrl(event.target.value)}
                  placeholder="https://..."
                  aria-label="Link to add"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void ingestFirstUrl();
                  }}
                />
                <button type="button" onClick={() => void ingestFirstUrl()} disabled={busy || !firstSourceUrl.trim()}>
                  Add link
                </button>
              </div>
              <label className="file-upload-button">
                <Upload size={14} />
                Choose file
                <input
                  type="file"
                  accept=".pdf,.docx,.epub,.csv,.tsv,.xlsx,.txt,.md,.vtt,.srt,.png,.jpg,.jpeg,.gif,.webp"
                  aria-label="Choose a file to add"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void ingestFirstFile(file);
                    event.target.value = "";
                  }}
                />
              </label>
              {libraryLocked && onOpenSettings && (
                <button type="button" className="secondary-button" onClick={onOpenSettings}>
                  Allow web search in Settings
                </button>
              )}
            </div>
          </div>
        )}

        {!libraryLocked && <div className="search-controls">
          <div className="discovery-panel-tabs">
            <button type="button" className={discoveryPanel === "standard" ? "active" : ""} onClick={() => setDiscoveryPanel("standard")}>
              <Search size={16} /> Standard discovery
            </button>
            <button type="button" className={discoveryPanel === "obscure" ? "active" : ""} onClick={() => setDiscoveryPanel("obscure")}>
              <Telescope size={16} /> Obscure academic
            </button>
          </div>

          <div className="search-query-row">
            <Search size={18} className="search-icon" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void runDiscovery()}
              placeholder="Research topic, question, or URL…"
              aria-label="Search query"
            />
            <button
              type="button"
              className="primary-button"
              aria-label="Run discovery search"
              onClick={() => void (discoveryPanel === "obscure" ? runObscureDiscovery() : runDiscovery())}
              disabled={busy || !query.trim()}
            >
              {busy ? "Searching…" : discoveryPanel === "obscure" ? "Find obscure papers" : "Find sources"}
            </button>
          </div>

          {discoveryPanel === "obscure" ? (
            <div className="obscure-discovery-controls">
              <select value={obscureTier} onChange={(e) => setObscureTier(e.target.value as typeof obscureTier)} aria-label="Obscure academic tier">
                {OBSCURE_TIERS.map((tier) => (
                  <option key={tier.id} value={tier.id}>{tier.label}</option>
                ))}
              </select>
              <p className="chat-hint">
                Ranks preprints, dissertations, niche theories, and forgotten papers by obscurity signals across open scholarly indexes.
              </p>
            </div>
          ) : (
          <div className="search-filters">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as LocateMode)}
              aria-label="Search mode"
            >
              <option value="omni_locator">All sources</option>
              <option value="academic">Academic</option>
              <option value="web">Web</option>
              <option value="security_research">Technical / security</option>
            </select>
            <select
              value={trustFilter}
              onChange={(e) => setTrustFilter(e.target.value as TrustLabel | "all")}
              aria-label="Trust filter"
            >
              {TRUST_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <label className="filter-check">
              <input type="checkbox" checked={includeLocal} onChange={(e) => setIncludeLocal(e.target.checked)} />
              Local index
            </label>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={includeExternal}
                disabled={snapshot?.project.egressMode === "local_only"}
                onChange={(e) => setIncludeExternal(e.target.checked)}
              />
              External indexes
            </label>
            <button
              type="button"
              className={`filter-mode-chip${localLibraryOnly ? " active" : ""}`}
              onClick={() => {
                setIncludeLocal(true);
                setIncludeExternal(false);
              }}
              title="Search only sources already in your project library"
            >
              Local library only
            </button>
          </div>
          )}
          {localLibraryOnly && (
            <div className="search-mode-banner local-only-banner" role="status">
              <Database size={16} />
              <span>
                <strong>Local library mode.</strong> Searching ingested sources in this project only — external discovery is off.
              </span>
            </div>
          )}
          {!localLibraryOnly && includeExternal && (
            <p className="search-mode-hint chat-hint">
              {mode === "academic"
                ? "Academic mode searches public scholarly metadata indexes, including PubMed and Europe PMC, and reports provider failures."
                : "External indexes require network and configured providers."}
              {exaConfigured && (
                <> <span className="provider-chip exa-provider-chip">Exa semantic search active</span></>
              )}
              {(!exaConfigured && !externalProviders.tavily) && (
                <> If nothing returns, use <strong>Local library only</strong> or add a manual seed.</>
              )}
            </p>
          )}
        </div>}

        {showHistory && runHistory.length > 0 && (
          <div className="locator-history" role="region" aria-label="Recent searches">
            {runHistory.map((run) => (
              <button
                key={run.id}
                type="button"
                className="history-chip"
                onClick={() => void runDiscovery(run.query)}
              >
                <span>{run.query}</span>
                <small>{run.resultCount} results · {new Date(run.createdAt).toLocaleDateString()}</small>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="search-results-pane flex-1 overflow-y-auto">
        {discoveryPanel === "standard" && searchWarnings.length > 0 && (
          <div className="search-mode-banner manual-seed-banner" role="status">
            <Shield size={16} />
            <span><strong>Coverage warning.</strong> {searchWarnings.join(" ")}</span>
          </div>
        )}
        {discoveryPanel === "obscure" && obscureResults.length > 0 ? (
          <div className="search-results-grid">
            {obscureResults.map((result, idx) => (
              <article key={`${result.sourceId}-${result.title}-${idx}`} className="search-result-card obscure-card">
                <div className="search-result-header">
                  <div className="search-result-title-block">
                    <h3>{result.title}</h3>
                    <div className="search-result-meta">
                      <span className="obscure-score-chip">Obscure {result.obscureScore}</span>
                      <span className="provider-chip">{result.sourceName || result.sourceId}</span>
                      {result.obscureSignals.map((signal) => (
                        <span key={signal} className="trust-chip">{signal}</span>
                      ))}
                    </div>
                    {result.uri && <p className="result-url">{result.uri}</p>}
                    <p className="result-snippet">{result.description}</p>
                  </div>
                  <div className="search-result-actions">
                    {result.uri && (
                      <button type="button" title="Open" onClick={() => window.open(result.uri!, "_blank", "noopener,noreferrer")}>
                        <ExternalLink size={14} />
                      </button>
                    )}
                    <button type="button" className="primary-button small" onClick={() => void ingestObscureResult(result)} disabled={busy}>
                      <Plus size={14} /> Add to project
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : discoveryPanel === "obscure" && obscureDiagnostics ? (
          <div className="search-empty">
            <Telescope size={48} />
            <h2>No obscure results yet</h2>
            <p>Try a niche topic, theory name, or author + field keyword.</p>
          </div>
        ) : filteredResults.length > 0 ? (
          <>
          {manualSeedOnly && (
            <div className="search-mode-banner manual-seed-banner" role="status">
              <Sparkles size={16} />
              <span>
                <strong>No automatic matches.</strong> This manual seed lets you capture the query as a starting note — click <strong>Add to project</strong> to keep it.
              </span>
            </div>
          )}
          <div className="search-results-grid">
            {filteredResults.map((result, idx) => (
              <article key={resultKey(result, idx)} className="search-result-card" data-testid="search-result">
                <div className="search-result-header">
                  <div className="search-result-title-block">
                    <h3>{result.title}</h3>
                    <div className="search-result-meta">
                      {result.locatorHints.providerClass === "local_index" && (
                        <span className="provider-chip local-library-chip">Your library</span>
                      )}
                      {result.locatorHints.providerClass === "academic_metadata" && (
                        <span className="provider-chip">Academic metadata</span>
                      )}
                      {(result.provider === "exa" || result.provider === "Exa") && (
                        <span className="provider-chip exa-provider-chip">External (Exa)</span>
                      )}
                      <span className="provider-chip">{result.provider}</span>
                      <span className={`handler-badge ${HANDLER_STYLES[result.recommendedHandler]}`}>
                        {HANDLER_LABELS[result.recommendedHandler]}
                      </span>
                      {result.locatorHints.trustLabel && (
                        <span className="trust-chip">{result.locatorHints.trustLabel.replace(/_/g, " ")}</span>
                      )}
                    </div>
                    {(result.url ?? result.uri) && (
                      <p className="result-url">{result.url ?? result.uri}</p>
                    )}
                  </div>
                  <div className="search-result-actions">
                    {(result.url ?? result.uri) && (
                      <button type="button" title="Open in new tab" onClick={() => openResult(result)}>
                        <ExternalLink size={14} />
                      </button>
                    )}
                    {result.recommendedHandler === "omni_dl" && (
                      <>
                        <button type="button" className="primary-button small" title="Ingest via OmniDL" onClick={() => void omnidlIngest(result)} disabled={busy}>
                          <Plus size={14} />
                          Ingest via OmniDL
                        </button>
                        <button type="button" title="Copy OmniDL handoff" onClick={() => void copyOmniDLHandoff(result)}>
                          <Copy size={14} />
                          Copy JSON
                        </button>
                      </>
                    )}
                    {(result.recommendedHandler === "local_ingest" || result.recommendedHandler === "locator_only") && (
                      <button
                        type="button"
                        className="primary-button small"
                        onClick={() => void handleIngest(result)}
                        disabled={busy}
                      >
                        <Plus size={14} />
                        Add to project
                      </button>
                    )}
                    {result.recommendedHandler === "manual_review" && (
                      <button type="button" className="warn-button small" onClick={() => openResult(result)}>
                        Review
                      </button>
                    )}
                  </div>
                </div>
                <p className="search-result-snippet">{result.snippet || result.description || "No preview available."}</p>
                {result.recommendedHandlerReason && (
                  <p className="handler-reason">{result.recommendedHandlerReason}</p>
                )}
                {result.riskTags.length > 0 && (
                  <div className="risk-tags">
                    {result.riskTags.map((tag) => (
                      <span key={tag} className="risk-tag">
                        <Shield size={12} />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
          </>
        ) : libraryLocked ? (
          <div className="search-empty">
            <Search size={48} />
            <h2>Nothing in this library yet</h2>
            <p>Add a link or file above. Question chat checks current public sources automatically; project source discovery and ingestion follow your egress settings.</p>
          </div>
        ) : (
          <div className="search-empty">
            <Search size={48} />
            <h2>Ready to discover</h2>
            <p>Try queries like:</p>
            <ul>
              <li><button type="button" className="link-button" onClick={() => { setDiscoveryPanel("obscure"); setObscureTier("preprint"); void runObscureDiscovery("site:arxiv.org obscure preprint survey"); }}>obscure arXiv preprints</button></li>
              <li><button type="button" className="link-button" onClick={() => { setDiscoveryPanel("obscure"); setObscureTier("niche_theory"); void runObscureDiscovery("niche theory underexplored paradigm"); }}>underexplored academic theories</button></li>
              <li><button type="button" className="link-button" onClick={() => { setDiscoveryPanel("obscure"); setObscureTier("dissertation"); void runObscureDiscovery("forgotten dissertation thesis"); }}>forgotten dissertations & PDFs</button></li>
              <li><button type="button" className="link-button" onClick={() => void runDiscovery("renewable energy policy meta-analysis")}>renewable energy policy meta-analysis</button></li>
              <li><button type="button" className="link-button" onClick={() => void runDiscovery("https://example.com")}>paste a URL directly</button></li>
            </ul>
          </div>
        )}
      </div>

      {diagnostics && (
        <footer className="search-diagnostics" aria-live="polite">
          <span>{filteredResults.length} shown</span>
          <span>Intent: {diagnostics.intent}</span>
          {diagnostics.external && (
            <span>Providers: {diagnostics.external.successCount}/{diagnostics.external.providerCount} OK</span>
          )}
          {diagnostics.providerClassCoverage?.map((coverage) => (
            <span key={coverage.providerClass} className={`provider-chip mini${coverage.status === "succeeded" ? "" : " warning"}`}>
              {coverage.providerClass.replace(/_/g, " ")}: {coverage.resultCount} · {coverage.status}
            </span>
          ))}
          {exaConfigured && includeExternal && (
            <span className="provider-chip exa-provider-chip mini">Exa ready</span>
          )}
        </footer>
      )}
    </div>
  );
}
