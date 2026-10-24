import { useEffect, useState } from "react";
import { api, type ProviderStatus, type ProviderCapabilitySetting } from "../api";
import { Project, EgressMode, AutonomyLevel, DepthMode } from "../../shared/types";
import { Download, Upload, Trash2, CheckCircle, AlertTriangle, Copy, Moon, Sun, Monitor } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RetrievalAuditsPanel } from "../components/RetrievalAuditsPanel";
import type { RetrievalAuditRecord } from "../../shared/types";
import { useTheme } from "../hooks/useTheme";
import type { ThemePreference } from "../utils/theme";

function selectableEgressMode(value: string | undefined): EgressMode {
  return value === "allow_configured_providers" ? "allow_configured_providers" : "local_only";
}

interface SettingsSurfaceProps {
  project: Project | null;
  onUpdate: (payload: Partial<Project> & { archived?: boolean }) => Promise<void>;
  onDelete: () => Promise<void>;
  onImport: (bundle: any) => Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}

export function SettingsSurface({
  project,
  onUpdate,
  onDelete,
  onImport,
  onError,
  onNotice
}: SettingsSurfaceProps) {
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();
  const [projectName, setProjectName] = useState(project?.name || "");
  const [projectDescription, setProjectDescription] = useState(project?.description || "");
  const [defaultDepth, setDefaultDepth] = useState<DepthMode>(project?.defaultDepth || "student");
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>(project?.autonomyLevel || "guided");
  const [egressMode, setEgressMode] = useState<EgressMode>(selectableEgressMode(project?.egressMode));

  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [settings, setSettings] = useState<ProviderCapabilitySetting[]>([]);
  const [retrievalConfig, setRetrievalConfig] = useState<any>(null);
  const [embeddingProviders, setEmbeddingProviders] = useState<Array<{ id: string; name: string; dimensions: number; active: boolean }>>([]);
  const [acquisitionHealth, setAcquisitionHealth] = useState<{
    reachable: boolean;
    baseUrl: string;
    latencyMs: number | null;
    message: string;
  } | null>(null);
  const [retrievalAudits, setRetrievalAudits] = useState<RetrievalAuditRecord[]>([]);
  const [backgroundJobs, setBackgroundJobs] = useState<Array<{ id: string; kind: string; status: string; createdAt: string }>>([]);
  const [publicConfig, setPublicConfig] = useState<{
    apiBaseUrl: string;
    omnidlUrl: string;
    extensionEndpoints: Record<string, string>;
  } | null>(null);
  const [providerTests, setProviderTests] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [busy, setBusy] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [watchlists, setWatchlists] = useState<Array<{ id: string; name: string; query: string; enabled: boolean }>>([]);
  const [newWatchlistQuery, setNewWatchlistQuery] = useState("");
  const [qualitySources, setQualitySources] = useState<Array<{ id: string; name: string; url: string; category: string; source: string; enabled: boolean }>>([]);
  const [newQualityName, setNewQualityName] = useState("");
  const [newQualityUrl, setNewQualityUrl] = useState("");
  const [newQualityCategory, setNewQualityCategory] = useState("General");
  const [qualityConfirmed, setQualityConfirmed] = useState(false);

  useEffect(() => {
    if (project) {
      setProjectName(project.name);
      setProjectDescription(project.description || "");
      setDefaultDepth(project.defaultDepth);
      setAutonomyLevel(project.autonomyLevel);
      setEgressMode(selectableEgressMode(project.egressMode));
    }
  }, [project]);

  useEffect(() => {
    if (project) void loadProviders();
  }, [project]);

  useEffect(() => {
    void loadQualityCatalog();
  }, []);

  async function loadQualityCatalog() {
    try {
      const catalog = await api.listQualitySources();
      setQualitySources(catalog.sources.map((source) => ({
        id: source.id,
        name: source.name,
        url: source.url,
        category: source.category,
        source: source.source,
        enabled: source.enabled
      })));
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function addQualitySourceEntry() {
    if (!newQualityName.trim() || !newQualityUrl.trim()) {
      onError("Name and URL are required for quality catalog entries.");
      return;
    }
    if (!qualityConfirmed) {
      onError("Confirm this source needs no manual API setup before adding.");
      return;
    }
    setBusy("quality_catalog");
    try {
      await api.addQualitySource({
        name: newQualityName.trim(),
        url: newQualityUrl.trim(),
        category: newQualityCategory.trim() || "General",
        accessType: "reference",
        notes: "Added from Settings",
        noManualSetupConfirmed: true
      });
      setNewQualityName("");
      setNewQualityUrl("");
      setQualityConfirmed(false);
      await loadQualityCatalog();
      onNotice("Quality source added to catalog");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function loadProviders() {
    if (!project) return;
    try {
      const [status, s, rConfig, embeddings, audits, jobs, config, watchlistRes, acquisition] = await Promise.all([
        api.providerStatus(),
        api.listProviderSettings(project.id),
        api.getRetrievalConfig(project.id),
        api.listEmbeddingProviders(),
        api.listRetrievalAudits(project.id),
        api.listBackgroundJobs(project.id),
        api.getPublicConfig(),
        api.listWatchlists(project.id).catch(() => ({ watchlists: [] })),
        api.acquisitionHealth().catch(() => null)
      ]);
      setProviders(status);
      setSettings(s);
      setRetrievalConfig(rConfig.config);
      setEmbeddingProviders(embeddings.providers);
      setRetrievalAudits(audits.audits);
      setBackgroundJobs(jobs.jobs);
      setAcquisitionHealth(acquisition);
      setPublicConfig({
        apiBaseUrl: config.apiBaseUrl,
        omnidlUrl: config.omnidlUrl,
        extensionEndpoints: config.extensionEndpoints
      });
      setWatchlists((watchlistRes.watchlists ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        query: item.query,
        enabled: item.enabled
      })));
    } catch (caught) {
      onError("Failed to load provider status");
    }
  }

  async function saveProjectSettings() {
    if (!project) return;
    setBusy("save");
    try {
      await onUpdate({
        name: projectName,
        description: projectDescription,
        defaultDepth,
        autonomyLevel,
        egressMode
      });
      onNotice("Project settings saved");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function saveRetrievalSettings() {
    if (!project || !retrievalConfig) return;
    setBusy("save-retrieval");
    try {
      await api.updateRetrievalConfig(project.id, retrievalConfig);
      onNotice("Retrieval settings saved");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function activateEmbeddingProvider(providerId: string) {
    setBusy(`embed-${providerId}`);
    try {
      await api.setEmbeddingProvider(providerId);
      const embeddings = await api.listEmbeddingProviders();
      setEmbeddingProviders(embeddings.providers);
      onNotice(`Embedding provider set to ${providerId}`);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : "Could not switch embedding provider");
    } finally {
      setBusy("");
    }
  }

  async function testProvider(provider: string) {
    setBusy(`test-${provider}`);
    try {
      const result = await api.testProvider({ provider });
      setProviderTests((current) => ({ 
        ...current, 
        [provider]: { ok: result.ok, message: result.message || (result.ok ? "Connection successful" : "Failed") } 
      }));
    } catch (caught) {
      setProviderTests((current) => ({ ...current, [provider]: { ok: false, message: String(caught) } }));
    } finally {
      setBusy("");
    }
  }

  async function toggleCapability(providerId: string, capabilityId: string, enabled: boolean) {
    if (!project) return;
    setBusy(`toggle-${capabilityId}`);
    try {
      const existing = settings.find((item) => item.providerId === providerId && item.capabilityId === capabilityId);
      await api.upsertProviderSetting(project.id, {
        providerId,
        capabilityId,
        enabled,
        settings: existing?.settings ?? {}
      });
      await loadProviders();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function updateCapabilityRiskLabel(providerId: string, capabilityId: string, riskLabel: string) {
    if (!project) return;
    setBusy(`risk-${capabilityId}`);
    try {
      const existing = settings.find((item) => item.providerId === providerId && item.capabilityId === capabilityId);
      await api.upsertProviderSetting(project.id, {
        providerId,
        capabilityId,
        enabled: existing?.enabled ?? true,
        settings: {
          ...(existing?.settings ?? {}),
          riskLabel
        }
      });
      await loadProviders();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function exportBundle() {
    if (!project) return;
    try {
      const bundle = await api.exportProject(project.id);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.name.replace(/\s+/g, "_")}-bundle.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      onError("Failed to export project bundle");
    }
  }

  async function handleImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy("import");
    try {
      const text = await file.text();
      const bundle = JSON.parse(text);
      await onImport(bundle);
      onNotice("Project bundle imported");
    } catch (caught) {
      onError("Failed to import project bundle");
    } finally {
      setBusy("");
      event.target.value = "";
    }
  }

  return (
    <div className="settings-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Workspace Configuration</span>
          <h1>System & Project Settings</h1>
        </div>
      </div>

      <div className="settings-layout">
        <section className="settings-section">
          <h2>Appearance</h2>
          <p className="field-hint">Choose how the workbench looks on this device. System follows your OS light/dark setting.</p>
          <div className="theme-preference-grid" role="radiogroup" aria-label="Color theme">
            {([
              { id: "light" as ThemePreference, label: "Light", Icon: Sun },
              { id: "dark" as ThemePreference, label: "Dark", Icon: Moon },
              { id: "system" as ThemePreference, label: "System", Icon: Monitor }
            ]).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={themePreference === id}
                className={`theme-preference-card${themePreference === id ? " active" : ""}`}
                onClick={() => setThemePreference(id)}
              >
                <Icon size={18} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="settings-section">
          <h2>Project Metadata</h2>
          <div className="settings-grid">
            <label className="settings-field">
              <span>Project Name</span>
              <input value={projectName} onChange={(e) => setProjectName(e.target.value)} />
            </label>
            <label className="settings-field">
              <span>Description</span>
              <textarea value={projectDescription} onChange={(e) => setProjectDescription(e.target.value)} rows={3} />
            </label>
            <div className="settings-row">
              <label className="settings-field">
                <span>Default Depth</span>
                <select value={defaultDepth} onChange={(e) => setDefaultDepth(e.target.value as DepthMode)}>
                  <option value="child">Child</option>
                  <option value="student">Student</option>
                  <option value="practitioner">Practitioner</option>
                  <option value="expert">Expert</option>
                </select>
              </label>
              <label className="settings-field">
                <span>Autonomy</span>
                <select value={autonomyLevel} onChange={(e) => setAutonomyLevel(e.target.value as AutonomyLevel)}>
                  <option value="assistive">Assistive</option>
                  <option value="guided">Guided</option>
                  <option value="autonomous">Autonomous</option>
                  <option value="full">Full</option>
                </select>
              </label>
            </div>
          </div>
          <button className="primary-button" onClick={() => void saveProjectSettings()} disabled={busy !== ""}>Save Project Settings</button>
        </section>

        <section className="settings-section">
          <h2>Privacy & Egress</h2>
          <div className="settings-grid">
            <label className="settings-field">
              <span>Egress Mode</span>
              <select value={egressMode} onChange={(e) => setEgressMode(e.target.value as EgressMode)}>
                <option value="local_only">Local Only (Block external providers)</option>
                <option value="allow_configured_providers">Allow Configured Providers</option>
              </select>
              <p className="field-hint">Local model inference stays on this device. This setting controls external LLMs and search engines.</p>
            </label>
          </div>
        </section>

        {retrievalConfig && (
          <section className="settings-section">
            <h2>Retrieval Configuration</h2>
            <div className="settings-grid">
              <div className="settings-row">
                <label className="settings-field">
                  <span>Max Passages</span>
                  <input type="number" value={retrievalConfig.maxPassages} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, maxPassages: parseInt(e.target.value) })} />
                </label>
                <label className="settings-field">
                  <span>Lexical Weight</span>
                  <input type="number" step="0.1" value={retrievalConfig.lexicalWeight} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, lexicalWeight: parseFloat(e.target.value) })} />
                </label>
                <label className="settings-field">
                  <span>Vector Weight</span>
                  <input type="number" step="0.1" value={retrievalConfig.vectorWeight} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, vectorWeight: parseFloat(e.target.value) })} />
                </label>
              </div>
              <div className="settings-row">
                <label className="settings-field">
                  <span>Recency Weight</span>
                  <input type="number" step="0.1" value={retrievalConfig.recencyWeight} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, recencyWeight: parseFloat(e.target.value) })} />
                </label>
                <label className="settings-field">
                  <span>Quality Weight</span>
                  <input type="number" step="0.1" value={retrievalConfig.qualityWeight} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, qualityWeight: parseFloat(e.target.value) })} />
                </label>
                <label className="settings-field">
                  <span>Min Score</span>
                  <input type="number" step="0.05" min={0} max={1} value={retrievalConfig.minScore ?? 0} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, minScore: parseFloat(e.target.value) })} />
                </label>
              </div>
              <label className="settings-field checkbox-field">
                <input type="checkbox" checked={retrievalConfig.requireCitations ?? true} onChange={(e) => setRetrievalConfig({ ...retrievalConfig, requireCitations: e.target.checked })} />
                <span>Require Citations</span>
              </label>
            </div>
            <button className="primary-button" onClick={() => void saveRetrievalSettings()} disabled={busy !== ""}>Save Retrieval Settings</button>
            <div className="settings-subsection">
              <h3>Retrieval audits</h3>
              <RetrievalAuditsPanel audits={retrievalAudits} compact />
            </div>
          </section>
        )}

        {publicConfig && (
          <section className="settings-section">
            <h2>Extension Integration</h2>
            <p className="field-hint">Point the OmniDL browser extension at this Scholar backend.</p>
            <div className="integration-copy-grid">
              <label className="settings-field">
                <span>Scholar API base URL</span>
                <div className="copy-row">
                  <input readOnly value={publicConfig.apiBaseUrl} />
                  <button type="button" onClick={() => void navigator.clipboard.writeText(publicConfig.apiBaseUrl).then(() => onNotice("API URL copied"))}>
                    <Copy size={14} />
                  </button>
                </div>
              </label>
              <label className="settings-field">
                <span>OmniDL daemon URL</span>
                <div className="copy-row">
                  <input readOnly value={publicConfig.omnidlUrl} />
                  <button type="button" onClick={() => void navigator.clipboard.writeText(publicConfig.omnidlUrl).then(() => onNotice("OmniDL URL copied"))}>
                    <Copy size={14} />
                  </button>
                </div>
              </label>
            </div>
            <details className="integration-endpoints">
              <summary>AIS endpoint map (`/api/ais/*`)</summary>
              <ul>
                {Object.entries(publicConfig.extensionEndpoints).map(([key, value]) => (
                  <li key={key}><code>{key}</code>: {value}</li>
                ))}
              </ul>
            </details>
          </section>
        )}

        {backgroundJobs.length > 0 && (
          <section className="settings-section">
            <h2>Background Jobs</h2>
            <div className="compact-list">
              {backgroundJobs.slice(0, 8).map((job) => (
                <div key={job.id} className="mini-item">
                  <strong>{job.kind}</strong>
                  <span>{job.status} · {new Date(job.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="settings-section">
          <h2>Embedding Provider</h2>
          <p className="field-hint">Controls local vector search over project sources. Question chat separately checks current public sources using only a sanitized question; sending private passages to a model follows project egress controls.</p>
          <div className="provider-list">
            {embeddingProviders.map((provider) => (
              <div key={provider.id} className={`provider-card ${provider.active ? "active" : ""}`}>
                <div className="provider-header">
                  <strong>{provider.name}</strong>
                  <span className="status-tag">{provider.dimensions}d</span>
                </div>
                <button
                  onClick={() => void activateEmbeddingProvider(provider.id)}
                  disabled={busy !== "" || provider.active}
                >
                  {provider.active ? "Active" : "Use this provider"}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="settings-section">
          <h2>Cognition &amp; Acquisition</h2>
          <p className="field-hint">
            No provider choice is needed. Routine work is routed to an installed local model; complex coding, reasoning, and creative tasks can escalate to Claude Code when external egress is allowed and approved.
            OmniDL capture uses the Acquisition Broker contract.
          </p>
          {providers?.cognition && (
            <div className="provider-list">
              {providers.cognition.providers.map((provider) => (
                <div key={provider.id} className={`provider-card ${provider.active ? "active" : ""}`}>
                  <div className="provider-header">
                    <strong>{provider.name}</strong>
                    <span className="status-tag">{provider.active ? "Active" : provider.status}</span>
                  </div>
                  <span className="field-hint">
                    {provider.egress ? "Cloud egress" : "Local"} · {provider.configured ? "configured" : "not configured"}
                    {provider.lastError ? ` · ${provider.lastError}` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="provider-card" style={{ marginTop: 8 }}>
            <div className="provider-header">
              <strong>OmniDL Acquisition Broker</strong>
              {acquisitionHealth?.reachable ? (
                <span className="status-tag ok"><CheckCircle size={12} /> Reachable</span>
              ) : (
                <span className="status-tag missing"><AlertTriangle size={12} /> Offline</span>
              )}
            </div>
            <span className="field-hint">
              {acquisitionHealth?.message || "Health not loaded"}
              {acquisitionHealth?.baseUrl ? ` · ${acquisitionHealth.baseUrl}` : ""}
            </span>
            <div className="provider-actions">
              <button
                type="button"
                onClick={() => void (async () => {
                  try {
                    const health = await api.acquisitionHealth();
                    setAcquisitionHealth(health);
                    onNotice(health.message);
                  } catch (caught) {
                    onError(caught instanceof Error ? caught.message : "Acquisition health check failed");
                  }
                })()}
                disabled={busy !== ""}
              >
                Probe OmniDL
              </button>
            </div>
          </div>
        </section>

        <section className="settings-section">
          <h2>Intelligence Providers</h2>
          <div className="provider-list">
            {providers && Object.entries(providers).map(([id, status]: [string, any]) => {
              if (id === "providerStatusVersion" || id === "cognition") return null;
              if (!status || typeof status !== "object" || !("configured" in status)) return null;
              return (
              <div key={id} className="provider-card">
                <div className="provider-header">
                  <strong>{id.toUpperCase()}</strong>
                  {status.configured ? (
                    <span className="status-tag ok"><CheckCircle size={12} /> Configured</span>
                  ) : (
                    <span className="status-tag missing"><AlertTriangle size={12} /> Missing Key</span>
                  )}
                </div>
                <div className="provider-actions">
                   <button onClick={() => void testProvider(id)} disabled={busy !== ""}>Test Connection</button>
                   {providerTests[id] && (
                     <span className={`test-result ${providerTests[id].ok ? "ok" : "fail"}`}>
                       {providerTests[id].ok ? "Success" : providerTests[id].message}
                     </span>
                   )}
                </div>
                <div className="capability-list">
                  {settings.filter(s => s.providerId === id).map(s => (
                    <label key={s.capabilityId} className="capability-item">
                      <input type="checkbox" checked={s.enabled} onChange={(e) => void toggleCapability(id, s.capabilityId, e.target.checked)} />
                      <span>{s.capabilityId.split(".").pop()}</span>
                      <select
                        value={typeof s.settings?.riskLabel === "string" ? s.settings.riskLabel : "medium"}
                        onChange={(e) => void updateCapabilityRiskLabel(id, s.capabilityId, e.target.value)}
                        disabled={busy !== ""}
                      >
                        <option value="low">Low Risk</option>
                        <option value="medium">Medium Risk</option>
                        <option value="high">High Risk</option>
                        <option value="critical">Critical Risk</option>
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            );})}
          </div>
        </section>

        <section className="settings-section">
          <h2>Locator watchlists</h2>
          <p className="chat-hint">Monitor recurring queries — runs appear in Search history.</p>
          <div className="quick-url-row">
            <input
              value={newWatchlistQuery}
              onChange={(e) => setNewWatchlistQuery(e.target.value)}
              placeholder="Query to monitor (e.g. site:arxiv.org topic)"
            />
            <button
              className="primary-button"
              disabled={!newWatchlistQuery.trim() || busy !== ""}
              onClick={() => void (async () => {
                if (!project || !newWatchlistQuery.trim()) return;
                setBusy("watchlist");
                try {
                  await api.createWatchlist(project.id, {
                    name: newWatchlistQuery.trim().slice(0, 64),
                    query: newWatchlistQuery.trim(),
                    enabled: true
                  });
                  setNewWatchlistQuery("");
                  await loadProviders();
                  onNotice("Watchlist created");
                } catch (caught) {
                  onError(caught instanceof Error ? caught.message : String(caught));
                } finally {
                  setBusy("");
                }
              })()}
            >
              Add watchlist
            </button>
          </div>
          <div className="compact-list">
            {watchlists.map((item) => (
              <article key={item.id} className="mini-item">
                <strong>{item.name}</strong>
                <span>{item.query}</span>
                <button
                  className="secondary-button small"
                  onClick={() => void api.runWatchlist(project!.id, item.id).then(() => onNotice("Watchlist run complete")).catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)))}
                >
                  Run now
                </button>
              </article>
            ))}
            {!watchlists.length && <p className="muted">No watchlists yet.</p>}
          </div>
        </section>

        <section className="settings-section">
          <h2>Quality Source Catalog</h2>
          <p className="muted">Curated discovery sources for Search and Locator. Built-in entries are read-only; add user sources below.</p>
          <div className="compact-list quality-catalog-list">
            {qualitySources.slice(0, 12).map((source) => (
              <article key={source.id} className="mini-item">
                <strong>{source.name}</strong>
                <span>{source.category}</span>
                <a href={source.url} target="_blank" rel="noreferrer">{source.url}</a>
                <span className="mode-chip">{source.source === "built_in" ? "Built-in" : "User"}</span>
              </article>
            ))}
            {!qualitySources.length && <p className="muted">Loading catalog…</p>}
          </div>
          <div className="quality-catalog-form">
            <input
              type="text"
              placeholder="Source name"
              value={newQualityName}
              onChange={(event) => setNewQualityName(event.target.value)}
            />
            <input
              type="url"
              placeholder="https://…"
              value={newQualityUrl}
              onChange={(event) => setNewQualityUrl(event.target.value)}
            />
            <input
              type="text"
              placeholder="Category"
              value={newQualityCategory}
              onChange={(event) => setNewQualityCategory(event.target.value)}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={qualityConfirmed}
                onChange={(event) => setQualityConfirmed(event.target.checked)}
              />
              <span>This source needs no manual API setup</span>
            </label>
            <button
              type="button"
              className="primary-button"
              disabled={busy === "quality_catalog"}
              onClick={() => void addQualitySourceEntry()}
            >
              Add quality source
            </button>
          </div>
        </section>

        <section className="settings-section danger-zone">
          <h2>Data Management</h2>
          <div className="action-grid">
            <button onClick={() => void exportBundle()}><Download size={16} /> Export Project Bundle</button>
            <label className="file-button">
              <Upload size={16} /> Import Project Bundle
              <input type="file" accept=".json" onChange={(e) => void handleImport(e)} />
            </label>
            <button className="danger" onClick={() => setConfirmDeleteOpen(true)}><Trash2 size={16} /> Delete Project Permanently</button>
          </div>
        </section>
      </div>
      {confirmDeleteOpen && (
        <ConfirmDialog
          title="Delete Project Permanently"
          message="This permanently deletes the project and all related sources, notes, artifacts, and graph records."
          confirmLabel="Delete Project"
          busy={busy === "delete_project"}
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={async () => {
            setBusy("delete_project");
            try {
              await onDelete();
            } catch (caught) {
              onError(caught instanceof Error ? caught.message : String(caught));
            } finally {
              setBusy("");
              setConfirmDeleteOpen(false);
            }
          }}
        />
      )}
    </div>
  );
}
