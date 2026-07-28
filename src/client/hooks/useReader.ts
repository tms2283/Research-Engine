import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { DocumentPayload, SelectionRecord, Passage, EgressControl } from "../../shared/types";
import { useApp } from "../contexts/AppContext";
import { useProject } from "../contexts/ProjectContext";

export interface EgressApprovalPrompt {
  action: string;
  settle: (control: EgressControl) => void;
}

export function useReader() {
  const { activeProjectId, project } = useProject();
  const { setBusy, setError } = useApp();
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [documentPayload, setDocumentPayload] = useState<DocumentPayload | null>(null);
  const [activeSelection, setActiveSelection] = useState<SelectionRecord | null>(null);
  const [focusPassageId, setFocusPassageId] = useState<string | null>(null);
  const [egressPrompt, setEgressPrompt] = useState<EgressApprovalPrompt | null>(null);

  useEffect(() => {
    if (!egressPrompt) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        egressPrompt.settle({ approved: false, redaction: "mask_sensitive" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [egressPrompt]);

  const loadDocument = useCallback(async (documentId: string) => {
    setBusy("document");
    try {
      const payload = await api.getDocument(documentId);
      setDocumentPayload(payload);
      setActiveDocumentId(documentId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [setBusy, setError]);

  const resolveActionEgress = useCallback(async (action: string): Promise<EgressControl> => {
    if (!project || project.egressMode === "local_only") {
      return { approved: false, redaction: "mask_sensitive" };
    }
    if (project.egressMode === "unrestricted") {
      return { approved: true, redaction: "none" };
    }
    return new Promise((resolve) => {
      setEgressPrompt({
        action,
        settle: (control) => {
          setEgressPrompt(null);
          resolve(control);
        }
      });
    });
  }, [project]);

  const createSelection = useCallback(async (passage: Passage, selectedText: string) => {
    if (!activeProjectId) return null;
    try {
      const result = await api.createSelection({
        projectId: activeProjectId,
        documentId: passage.documentId,
        passageId: passage.id,
        selectedText,
        contextBefore: "",
        contextAfter: "",
        charStart: passage.charStart,
        charEnd: passage.charEnd,
        anchorJson: {
          ordinal: passage.ordinal,
          heading: passage.heading
        }
      });
      setActiveSelection(result);
      return result;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return null;
    }
  }, [activeProjectId, setError]);

  return {
    activeDocumentId,
    setActiveDocumentId,
    documentPayload,
    activeSelection,
    setActiveSelection,
    focusPassageId,
    setFocusPassageId,
    loadDocument,
    resolveActionEgress,
    egressPrompt,
    createSelection
  };
}
