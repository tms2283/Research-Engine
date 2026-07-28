import { useCallback } from "react";
import { api } from "../api";
import { Surface } from "../components/Header";

interface UseGlobalMarkupOptions {
  activeProjectId: string;
  surface: Surface;
  activeSelectionId: string | null;
  activeDocumentId: string | null;
  refreshProject: () => Promise<void>;
  setMessage: (message: string) => void;
  setError: (message: string) => void;
}

export function useGlobalMarkup({
  activeProjectId,
  surface,
  activeSelectionId,
  activeDocumentId,
  refreshProject,
  setMessage,
  setError
}: UseGlobalMarkupOptions) {
  return useCallback(async (markupType: "note" | "highlight" | "markup") => {
    if (!activeProjectId) return;
    const selectedText = window.getSelection()?.toString().replace(/\s+/g, " ").trim() || "";
    const fallback = markupType === "note" ? "App note" : markupType === "highlight" ? "App highlight" : "App markup";
    try {
      await api.createMarkup({
        projectId: activeProjectId,
        targetKind: surface,
        targetId: activeSelectionId || activeDocumentId || activeProjectId,
        markupType,
        selectedText: selectedText || null,
        body: selectedText ? "" : fallback,
        color: markupType === "highlight" ? "gold" : markupType === "markup" ? "indigo" : "teal",
        anchorJson: {
          surface,
          documentId: activeDocumentId || null,
          selectionId: activeSelectionId || null,
          url: window.location.href
        }
      });
      window.getSelection()?.removeAllRanges();
      await refreshProject();
      setMessage(`${markupType === "note" ? "Note" : markupType === "highlight" ? "Highlight" : "Markup"} attached`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [
    activeDocumentId,
    activeProjectId,
    activeSelectionId,
    refreshProject,
    setError,
    setMessage,
    surface
  ]);
}
