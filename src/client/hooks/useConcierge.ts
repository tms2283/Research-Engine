import { useCallback, useState } from "react";
import { api } from "../api";
import { ConciergeTurn, DepthMode } from "../../shared/types";

export interface ConciergeTranscriptEntry {
  turn: ConciergeTurn;
  pending?: boolean;
}

interface UseConciergeOptions {
  projectId: string;
  resolveEgress: (action: string) => Promise<{ approved: boolean; redaction: "none" | "mask_sensitive" }>;
  onError: (message: string) => void;
}

export function useConcierge({ projectId, resolveEgress, onError }: UseConciergeOptions) {
  const [transcript, setTranscript] = useState<ConciergeTranscriptEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (input: string, options?: {
      intentOverride?: "explain" | "research" | "compare" | "navigate";
      frameworkId?: string;
      depthMode?: DepthMode;
      researchLineId?: string;
      epistemicObjectId?: string;
      pinRelated?: boolean;
    }) => {
      const trimmed = input.trim();
      if (!trimmed || !projectId) return null;
      setBusy(true);
      try {
        const egress = await resolveEgress("Concierge request");
        const turn = await api.concierge({
          projectId,
          input: trimmed,
          intentOverride: options?.intentOverride,
          frameworkId: options?.frameworkId,
          depthMode: options?.depthMode,
          researchLineId: options?.researchLineId,
          epistemicObjectId: options?.epistemicObjectId,
          pinRelated: options?.pinRelated,
          egress
        });
        setTranscript((current) => [...current, { turn }]);
        return turn;
      } catch (caught) {
        onError(caught instanceof Error ? caught.message : "Concierge request failed");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [projectId, resolveEgress, onError]
  );

  const clear = useCallback(() => setTranscript([]), []);

  return { transcript, busy, submit, clear };
}
