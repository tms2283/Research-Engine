import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { SelectionRecord, DepthMode, SearchResult, EgressControl } from "../../shared/types";
import { useApp } from "../contexts/AppContext";
import { useProject } from "../contexts/ProjectContext";

export function useIntelligence() {
  const { setBusy, setError } = useApp();
  const { activeProjectId } = useProject();
  const [depthMode, setDepthMode] = useState<DepthMode>("student");
  const [explanation, setExplanation] = useState("");
  const [related, setRelated] = useState<SearchResult[]>([]);

  useEffect(() => {
    setExplanation("");
    setRelated([]);
  }, [activeProjectId]);

  const explain = useCallback(async (selection: SelectionRecord | null, egress?: EgressControl, overrideDepth?: DepthMode) => {
    if (!activeProjectId || !selection) return;
    setBusy("explain");
    setError("");
    try {
      const result = await api.explainSelection({
        projectId: activeProjectId,
        selectionId: selection.id,
        depthMode: overrideDepth || depthMode,
        egress
      });
      setExplanation(result.explanation);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeProjectId, depthMode, setBusy, setError]);

  return {
    depthMode,
    setDepthMode,
    explanation,
    related,
    explain
  };
}
