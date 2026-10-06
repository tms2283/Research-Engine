import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Trash2, X, Shield } from "lucide-react";
import { sourceCardFacts } from "../../shared/sourceCard";
import { 
  Source, 
  SourceAuditPayload, 
  TrustLabel,
  ActivityLogRecord
} from "../../shared/types";

export interface SourceDraft {
  title: string;
  trustLabel: TrustLabel;
  summary: string;
}

interface SourceDetailDrawerProps {
  source: Source;
  audit?: SourceAuditPayload;
  isEditing: boolean;
  draft: SourceDraft | null;
  busy: string;
  onClose: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onRefresh: () => void;
  onDelete: () => void;
  onLoadAudit: () => void;
  onUpdateDraft: (next: SourceDraft) => void;
}

export function SourceDetailDrawer({
  source,
  audit,
  isEditing,
  draft,
  busy,
  onClose,
  onEdit,
  onCancel,
  onSave,
  onRefresh,
  onDelete,
  onLoadAudit,
  onUpdateDraft
}: SourceDetailDrawerProps) {
  const [eventFilter, setEventFilter] = useState<"all" | "ingest" | "refresh" | "update" | "delete">("all");
  const card = sourceCardFacts(source);

  useEffect(() => {
    onLoadAudit();
  }, [source.id]);
  
  const filteredEvents = useMemo(() => {
    if (!audit) return [];
    if (eventFilter === "all") return audit.recentEvents;
    const prefix = eventFilter === "ingest"
      ? "source_ingested"
      : eventFilter === "refresh"
        ? "source_refreshed"
        : eventFilter === "update"
          ? "source_updated"
          : "source_deleted";
    return audit.recentEvents.filter((event) => event.eventType === prefix);
  }, [audit, eventFilter]);

  return (
    <div className="source-detail-drawer fixed right-0 top-0 h-full w-96 bg-white shadow-xl z-50 border-l flex flex-col">
      <div className="drawer-header p-4 border-b flex justify-between items-center bg-slate-50">
        <h2 className="text-lg font-bold text-slate-800">Source Details</h2>
        <button className="text-slate-400 hover:text-slate-600 transition-colors" onClick={onClose}>
          <X size={20} />
        </button>
      </div>

      <div className="drawer-content flex-1 overflow-y-auto p-4">
        {isEditing && draft ? (
          <div className="source-edit-form space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Title
              <input 
                className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                value={draft.title} 
                onChange={(e) => onUpdateDraft({ ...draft, title: e.target.value })} 
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Trust Level
              <select 
                className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                value={draft.trustLabel} 
                onChange={(e) => onUpdateDraft({ ...draft, trustLabel: e.target.value as TrustLabel })}
              >
                <option value="primary_source">Primary Source</option>
                <option value="web_secondary">Web Secondary</option>
                <option value="user_note">User Note</option>
                <option value="unverified_claim">Unverified Claim</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Summary
              <textarea 
                className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                value={draft.summary} 
                rows={6}
                onChange={(e) => onUpdateDraft({ ...draft, summary: e.target.value })} 
              />
            </label>
            <div className="form-actions flex gap-2 pt-4">
              <button 
                className="flex-1 py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
                onClick={onSave} 
                disabled={busy !== ""}
              >
                Save Changes
              </button>
              <button 
                className="flex-1 py-2 px-4 border border-slate-300 rounded-md shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                onClick={onCancel}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="source-overview">
              <h3 className="text-xl font-bold text-slate-900">{source.title}</h3>
              <div className="flex items-center gap-2 mt-2">
                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${source.trustLabel === 'primary_source' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                  {source.trustLabel.replace(/_/g, " ")}
                </span>
                <span className="text-xs text-slate-500 font-mono">HASH: {source.hash.slice(0, 8)}</span>
              </div>
              <p className="mt-4 text-sm text-slate-600 leading-relaxed italic border-l-4 border-slate-200 pl-4">
                {source.summary || "No summary available."}
              </p>
              <div className="source-card mt-4 text-sm text-slate-700 space-y-1" aria-label="Source card">
                <div><span className="font-bold">Orientation:</span> {card.orientation}</div>
                <div><span className="font-bold">Access:</span> {card.accessClass}</div>
                {card.warnings.length > 0 && (
                  <ul className="text-xs text-amber-700 list-disc pl-4">
                    {card.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                )}
                {audit && audit.stats.warningCount > 0 && (
                  <ul className="text-xs text-amber-700 list-disc pl-4">
                    {audit.stats.warnings.map((warning) => <li key={warning}>{warning.replace(/_/g, " ")}</li>)}
                  </ul>
                )}
              </div>
              <div className="mt-4 text-xs text-slate-400 space-y-1">
                {source.uri && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold">URI:</span>
                    <a href={source.uri} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline truncate">{source.uri}</a>
                  </div>
                )}
                <div><span className="font-bold">ADDED:</span> {new Date(source.createdAt).toLocaleDateString()}</div>
              </div>
            </div>

            <div className="drawer-actions flex flex-wrap gap-2">
              <button 
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-medium hover:bg-slate-200 transition-colors"
                onClick={onEdit}
              >
                <Plus size={14} /> Edit
              </button>
              <button 
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-medium hover:bg-slate-200 transition-colors disabled:opacity-50"
                onClick={onRefresh} 
                disabled={busy !== ""}
              >
                <RefreshCw size={14} /> Refresh
              </button>
              <button 
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-700 rounded-md text-xs font-medium hover:bg-red-100 transition-colors disabled:opacity-50"
                onClick={onDelete} 
                disabled={busy !== ""}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>

            <div className="source-audit space-y-4 pt-6 border-t">
              <div className="audit-header flex justify-between items-center">
                <h4 className="text-sm font-bold text-slate-800 uppercase tracking-tight">System Audit & Stats</h4>
                {!audit && (
                  <button className="text-indigo-600 hover:text-indigo-800 text-xs font-medium" onClick={onLoadAudit}>
                    Load Audit Trail
                  </button>
                )}
              </div>
              
              {audit && (
                <div className="audit-details space-y-6 animate-in fade-in duration-300">
                  <div className="stats-grid grid grid-cols-3 gap-2">
                    <div className="stat-card p-3 bg-slate-50 rounded-lg text-center border border-slate-100">
                      <div className="text-lg font-bold text-slate-900">{audit.stats.passageCount}</div>
                      <div className="text-[10px] text-slate-500 uppercase">Passages</div>
                    </div>
                    <div className="stat-card p-3 bg-slate-50 rounded-lg text-center border border-slate-100">
                      <div className="text-lg font-bold text-slate-900">{audit.stats.wordCount}</div>
                      <div className="text-[10px] text-slate-500 uppercase">Words</div>
                    </div>
                    <div className="stat-card p-3 bg-slate-50 rounded-lg text-center border border-slate-100">
                      <div className="text-lg font-bold text-slate-900">{Math.round(audit.stats.qualityScore * 100)}%</div>
                      <div className="text-[10px] text-slate-500 uppercase">{audit.stats.qualityBand}</div>
                    </div>
                  </div>

                  {audit.stats.warningCount > 0 && (
                    <div className="quality-warning-list p-3 bg-amber-50 border border-amber-100 rounded-lg">
                      <h5 className="text-[10px] font-bold text-amber-800 uppercase mb-2 flex items-center gap-1">
                        <Shield size={10} /> Extraction Warnings
                      </h5>
                      <ul className="text-xs text-amber-700 space-y-1 list-disc pl-4">
                        {audit.stats.warnings.map((warning, i) => (
                          <li key={i}>{warning.replace(/_/g, " ")}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="activity-log-section space-y-3">
                    <h5 className="text-[10px] font-bold text-slate-500 uppercase">Recent Activity</h5>
                    <div className="audit-filter-row flex gap-1 pb-2 overflow-x-auto">
                      {(["all", "ingest", "refresh", "update", "delete"] as const).map(f => (
                        <button 
                          key={f}
                          className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-colors whitespace-nowrap ${eventFilter === f ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                          onClick={() => setEventFilter(f)}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <div className="audit-log space-y-2">
                      {filteredEvents.map((event: ActivityLogRecord) => (
                        <div key={event.id} className="log-item p-2 bg-white border border-slate-100 rounded text-[11px] leading-tight shadow-sm">
                          <div className="text-slate-400 font-mono mb-1">{new Date(event.createdAt).toLocaleString()}</div>
                          <div className="text-slate-700">{event.message}</div>
                        </div>
                      ))}
                      {filteredEvents.length === 0 && (
                        <div className="text-center py-8 text-xs text-slate-400 italic">No events match this filter.</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
