import type { ProviderTestResult } from "../api";

export function ProviderRow({
  name,
  capability,
  env,
  configured,
  enabled,
  toggleDisabled,
  onToggle,
  onTest,
  testing,
  testResult
}: {
  name: string;
  capability: string;
  env: string;
  configured?: boolean;
  enabled?: boolean;
  toggleDisabled?: boolean;
  onToggle?: (enabled: boolean) => void;
  onTest?: () => void;
  testing?: boolean;
  testResult?: ProviderTestResult;
}) {
  return (
    <div className="provider-row">
      <strong>{name}</strong>
      <span>{capability}</span>
      <code>{env}</code>
      <small className={configured ? "provider-status ok" : "provider-status"}>{configured ? "configured" : "not configured"}</small>
      {typeof enabled === "boolean" && onToggle && (
        <label className="provider-toggle">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onToggle(event.target.checked)}
            disabled={Boolean(toggleDisabled)}
          />
          <span>{enabled ? "capability enabled" : "capability disabled"}</span>
        </label>
      )}
      {(onTest || testResult) && (
        <div className="provider-actions">
          {onTest && <button className="secondary-button" onClick={onTest} disabled={Boolean(testing)}>{testing ? "Testing..." : "Test"}</button>}
          {testResult && <small className={testResult.ok ? "provider-test ok" : "provider-test"}>{testResult.message}</small>}
        </div>
      )}
    </div>
  );
}
