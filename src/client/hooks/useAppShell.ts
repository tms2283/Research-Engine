import { useCallback, useEffect, useMemo, useState } from "react";
import { Surface } from "../components/Header";
import { DepthMode, EgressControl, Passage, ProjectSnapshot, SelectionRecord } from "../../shared/types";

interface UseAppShellParams {
  createProjectAction: (name: string) => Promise<void>;
  refreshProject: () => Promise<void>;
  loadDocument: (documentId: string) => Promise<void>;
  resolveActionEgress: (action: string) => Promise<EgressControl>;
  explain: (selection: SelectionRecord | null, egress: EgressControl, overrideDepth?: DepthMode) => Promise<void>;
  loadGraph: (refId?: string) => Promise<void>;
  createSelection: (passage: Passage, selectedText: string) => Promise<SelectionRecord | null>;
  snapshot: ProjectSnapshot | null;
  activeDocumentId: string | null;
}

export function useAppShell({
  createProjectAction,
  refreshProject,
  loadDocument,
  resolveActionEgress,
  explain,
  loadGraph,
  createSelection,
  snapshot,
  activeDocumentId
}: UseAppShellParams) {
  const [surface, setSurface] = useState<Surface>("reader");

  const explainWithEgress = useCallback(async (selection: SelectionRecord | null, overrideDepth?: DepthMode) => {
    const egress = await resolveActionEgress("Explain selection");
    await explain(selection, egress, overrideDepth);
  }, [explain, resolveActionEgress]);

  const createSelectionAndExplain = useCallback(async (passage: Passage, selectedText: string) => {
    const selection = await createSelection(passage, selectedText);
    if (!selection) return;
    await explainWithEgress(selection);
    await loadGraph(selection.id);
  }, [createSelection, explainWithEgress, loadGraph]);

  const createProjectFromHeader = useCallback(async (name: string) => {
    await createProjectAction(name);
    setSurface("notebook");
  }, [createProjectAction]);

  const onIngested = useCallback(async (documentId: string) => {
    await refreshProject();
    await loadDocument(documentId);
  }, [refreshProject, loadDocument]);

  useEffect(() => {
    if (!snapshot?.documents.length) return;
    const activeStillExists = Boolean(activeDocumentId && snapshot.documents.some((document) => document.id === activeDocumentId));
    if (activeStillExists) return;
    const firstDocumentId = snapshot.documents[0]?.id;
    if (!firstDocumentId) return;
    void loadDocument(firstDocumentId);
  }, [snapshot?.project.id, snapshot?.documents, activeDocumentId, loadDocument]);

  const selectedArtifact = useMemo(() => snapshot?.artifacts?.[0] ?? null, [snapshot?.artifacts]);

  return {
    surface,
    setSurface,
    explainWithEgress,
    createSelectionAndExplain,
    createProjectFromHeader,
    onIngested,
    selectedArtifact
  };
}
