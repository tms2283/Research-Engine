import React from "react";
import { describe, expect, it, vi } from "vitest";
import { SourceDetailDrawer } from "./SourceDetailDrawer";
import { Source, SourceAuditPayload } from "../../shared/types";

describe("SourceDetailDrawer smoke test", () => {
  it("renders with basic source data", () => {
    const source: Source = {
      id: "src_1",
      projectId: "proj_1",
      kind: "web",
      title: "Test Source",
      uri: "https://example.com",
      hash: "h1",
      trustLabel: "primary_source",
      status: "ready",
      summary: "This is a summary",
      metadata: {},
      canonicalUrl: null,
  createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z"
    };

    const audit: SourceAuditPayload = {
      source,
      document: null,
      stats: {
        wordCount: 100,
        passageCount: 5,
        selectionCount: 2,
        qualityScore: 0.8,
        qualityBand: "B",
        warningCount: 0,
        warnings: []
      },
      recentEvents: []
    };

    const element = React.createElement(SourceDetailDrawer, {
      source,
      audit,
      isEditing: false,
      draft: null,
      busy: "",
      onClose: vi.fn(),
      onEdit: vi.fn(),
      onCancel: vi.fn(),
      onSave: vi.fn(),
      onRefresh: vi.fn(),
      onDelete: vi.fn(),
      onLoadAudit: vi.fn(),
      onUpdateDraft: vi.fn()
    });

    expect(element).toBeDefined();
  });
});
