import { useCallback } from "react";
import { api } from "../api";
import { ArtifactType } from "../../shared/types";
import { Surface } from "../components/Header";

interface UseSelectionPaneActionsOptions {
  activeProjectId: string;
  activeSelectionId: string | null;
  refreshProject: () => Promise<void>;
  resolveActionEgress: (actionLabel: string) => Promise<{ approved?: boolean; redaction: "none" | "mask_sensitive" }>;
  setBusy: (value: string) => void;
  setSurface: (surface: Surface) => void;
  setMessage: (message: string) => void;
  setError: (message: string) => void;
}

export function useSelectionPaneActions({
  activeProjectId,
  activeSelectionId,
  refreshProject,
  resolveActionEgress,
  setBusy,
  setSurface,
  setMessage,
  setError
}: UseSelectionPaneActionsOptions) {
  const createNoteFromSelection = useCallback(async () => {
    if (!activeSelectionId) return;
    try {
      await api.createNoteFromSelection(activeSelectionId);
      await refreshProject();
      setMessage("Note created");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [activeSelectionId, refreshProject, setError, setMessage]);

  const promoteSelectionToEvidence = useCallback(async () => {
    if (!activeSelectionId) return;
    setBusy("evidence");
    try {
      await api.createClaimFromSelection(activeSelectionId);
      await refreshProject();
      setSurface("evidence");
      setMessage("Selection promoted to Evidence");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeSelectionId, refreshProject, setBusy, setError, setMessage, setSurface]);

  const generateArtifactFromSelection = useCallback(async (type: ArtifactType) => {
    setBusy("artifact");
    try {
      const egress = await resolveActionEgress(`Generate ${type}`);
      await api.generateArtifact({
        projectId: activeProjectId,
        type,
        selectionId: activeSelectionId ?? undefined,
        egress
      });
      await refreshProject();
      setSurface("outputs");
      setMessage(`${type} generated`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [
    activeProjectId,
    activeSelectionId,
    refreshProject,
    resolveActionEgress,
    setBusy,
    setError,
    setMessage,
    setSurface
  ]);

  return { createNoteFromSelection, generateArtifactFromSelection, promoteSelectionToEvidence };
}
