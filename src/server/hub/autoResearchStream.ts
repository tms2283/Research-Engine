type RunStreamListener = (event: string, data: Record<string, unknown>) => void;

const runListeners = new Map<string, Set<RunStreamListener>>();

export function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function publishAgentRunEvent(runId: string, event: string, data: Record<string, unknown>) {
  const listeners = runListeners.get(runId);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(event, data);
  }
}

export function subscribeAgentRunStream(runId: string, listener: RunStreamListener) {
  const set = runListeners.get(runId) || new Set<RunStreamListener>();
  set.add(listener);
  runListeners.set(runId, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) runListeners.delete(runId);
  };
}

export function clearAgentRunStream(runId: string) {
  runListeners.delete(runId);
}
