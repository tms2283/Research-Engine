import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { classifyConciergeIntent, orchestrateConcierge } from "./hub/concierge";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { embeddingRegistry } from "./hub/embeddingRegistry";
import { nowIso } from "./db/index";
import { createResearchLine, getResearchLine } from "./hub/researchLines";
import { createEpistemicObject, getEpistemicObjectTimeline } from "./hub/epistemicObjects";
import { discoveryRegistry } from "./hub/discoveryRegistry";
import { cognitionRegistry } from "./hub/cognition";

describe("classifyConciergeIntent", () => {
  it("classifies navigation requests with a surface noun", () => {
    expect(classifyConciergeIntent("Show me the graph").intent).toBe("navigate");
    expect(classifyConciergeIntent("Show me the graph").surface?.surface).toBe("graph");
    expect(classifyConciergeIntent("Open my notes").surface?.surface).toBe("notebook");
    expect(classifyConciergeIntent("go to settings").surface?.surface).toBe("settings");
  });

  it("routes relational 'show me how X compares' to compare, not navigate", () => {
    expect(classifyConciergeIntent("Show me how CRISPR compares to base editing").intent).toBe("compare");
    expect(classifyConciergeIntent("What is the difference between mRNA and DNA vaccines?").intent).toBe("compare");
  });

  it("classifies research imperatives and extracts the topic", () => {
    const result = classifyConciergeIntent("Research the history of perovskite solar cells");
    expect(result.intent).toBe("research");
    expect(result.topic).toBe("the history of perovskite solar cells");

    const deep = classifyConciergeIntent("Find everything on quantum error correction");
    expect(deep.intent).toBe("research");
    expect(deep.topic).toBe("quantum error correction");
  });

  it("defaults to explain for topical questions", () => {
    expect(classifyConciergeIntent("Tell me about tardigrade cryptobiosis").intent).toBe("explain");
    expect(classifyConciergeIntent("Why does the sky appear blue?").intent).toBe("explain");
  });
});

describe("orchestrateConcierge", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
    vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [],
      diagnostics: {
        providers: [{ sourceId: "brave", sourceName: "Brave Search", status: "empty", resultCount: 0 }],
        coverageGaps: [],
        redundantRecordCount: 0,
        uniqueProviderCount: 0,
        selectedProviderCount: 1
      }
    });
    vi.spyOn(embeddingRegistry, "embed").mockResolvedValue({
      embedding: new Array(32).fill(0),
      model: "test-model",
      provider: "test-provider"
    });
  });

  afterEach(() => {
    handle.cleanup();
    vi.restoreAllMocks();
  });

  function seedPassages(contents: string[]) {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_conc", handle.projectId, "text", "Concierge Source", null, null, "h_conc", "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_conc", handle.projectId, "src_conc", "Concierge Source", "text", "provided_text", 200, timestamp);
    contents.forEach((content, index) => {
      const passageId = `pas_conc_${index}`;
      handle.db.prepare(`
        insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(passageId, handle.projectId, "src_conc", "doc_conc", index, null, content, 0, content.length, 20);
      handle.db.prepare(`
        insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
        values (?, ?, ?, ?, ?, ?)
      `).run(passageId, handle.projectId, "doc_conc", "src_conc", "Concierge Source", content);
    });
  }

  function stubPublicWebResult() {
    vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [{
        title: "Current public research",
        uri: "https://example.org/research",
        description: "A current public source about the requested topic.",
        kind: "web",
        trustLabel: "primary_source",
        sourceId: "brave",
        sourceName: "Brave Search",
        score: 0.9
      }],
      diagnostics: {
        providers: [{ sourceId: "brave", sourceName: "Brave Search", status: "succeeded", resultCount: 1 }],
        coverageGaps: [],
        redundantRecordCount: 0,
        uniqueProviderCount: 1,
        selectedProviderCount: 1
      }
    });
  }

  it("returns a navigate turn with a descend chip and no generated text", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Show me the graph"
    });
    expect(turn.intent).toBe("navigate");
    expect(turn.answerMarkdown).toBeNull();
    expect(turn.grounding).toBeNull();
    expect(turn.descend[0].surface).toBe("graph");
    expect(turn.steps.some((step) => step.kind === "navigate" && step.status === "ok")).toBe(true);
  });

  it("refuses (never guesses) when explain finds no evidence, and offers escalation", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about dark matter halos"
    });
    expect(turn.intent).toBe("explain");
    expect(turn.answerMarkdown).toBeNull();
    expect(turn.refusal?.reason).toContain("couldn't ground");
    expect(turn.refusal?.suggestions.length).toBeGreaterThan(0);
    expect(turn.escalation?.topic).toBe("Tell me about dark matter halos");
    expect(turn.webResearch?.status).toBe("no_online_sources");
    expect(turn.coverage.tiers.find((tier) => tier.name === "web")?.searched).toBe(true);
    const local = turn.coverage.tiers.find((tier) => tier.name === "local");
    expect(local?.searched).toBe(true);
    expect(local?.hits).toBe(0);
  });

  it("keeps a public web answer separate when the project has no matching evidence", async () => {
    stubPublicWebResult();
    const complete = vi.spyOn(cognitionRegistry, "complete").mockResolvedValue({
      text: "The current public source reports a new finding [W1].",
      provider: "test-provider",
      model: "test-model"
    });

    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "What is the current research?"
    });

    expect(turn.refusal?.reason).toContain("project sources");
    expect(turn.answerMarkdown).toBeNull();
    expect(turn.webResearch?.synthesis?.text).toContain("[W1]");
    expect(turn.webResearch?.synthesis?.grounding.warnings).toContain("public_search_snippets_not_independently_verified");
    const publicSynthesisCall = complete.mock.calls.find(([prompt]) => prompt.includes("Public search results:"));
    expect(publicSynthesisCall?.[2]).toMatchObject({ allowed: true, remoteAllowed: false });
    const decisions = handle.db.prepare(
      "select decision from egress_decisions where project_id = ?"
    ).all(handle.projectId) as Array<{ decision: string }>;
    expect(decisions.some((row) => row.decision === "deny")).toBe(true);
  });

  it("sends a public web synthesis off-machine only after the project egress decision allows it", async () => {
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);
    stubPublicWebResult();
    const complete = vi.spyOn(cognitionRegistry, "complete").mockResolvedValue({
      text: "The current public source reports a new finding [W1].",
      provider: "test-provider",
      model: "test-model"
    });

    await orchestrateConcierge({
      projectId: handle.projectId,
      input: "What is the current research?",
      egress: { approved: true, redaction: "mask_sensitive" }
    });

    const publicSynthesisCall = complete.mock.calls.find(([prompt]) => prompt.includes("Public search results:"));
    expect(publicSynthesisCall?.[2]).toMatchObject({ allowed: true, remoteAllowed: true });
    const decisions = handle.db.prepare(
      "select decision from egress_decisions where project_id = ?"
    ).all(handle.projectId) as Array<{ decision: string }>;
    expect(decisions.some((row) => row.decision === "allow")).toBe(true);
  });

  it("compares private project passages with current web evidence only through the local provider", async () => {
    const privatePassage = "PRIVATE_TEST_DETAIL: tardigrades tolerate desiccation through cryptobiosis.";
    seedPassages([privatePassage]);
    stubPublicWebResult();
    const complete = vi.spyOn(cognitionRegistry, "complete").mockImplementation(async (prompt) => {
      if (prompt.includes("Reply with exactly one token")) {
        return { text: "SUPPORTED", provider: "test-provider", model: "test-model" };
      }
      if (prompt.includes("Public search results:")) {
        return { text: "The public result discusses current tardigrade research [W1].", provider: "test-provider", model: "test-model" };
      }
      return { text: "Tardigrades tolerate desiccation through cryptobiosis [S1].", provider: "test-provider", model: "test-model" };
    });
    const completeLocal = vi.spyOn(cognitionRegistry, "completeLocal").mockImplementation(async (prompt) => {
      expect(prompt).toContain(privatePassage);
      expect(prompt).toContain("Current public search results:");
      return { text: "The project passage agrees with the current search result [P1] [W1].", provider: "ollama", model: "local-test" };
    });

    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about tardigrade cryptobiosis"
    });

    const callsContainingPrivateEvidence = complete.mock.calls.filter(([prompt]) => prompt.includes(privatePassage));
    expect(callsContainingPrivateEvidence).toEqual([]);
    expect(turn.webResearch?.localComparison).toMatchObject({ status: "proposal", model: "local-test" });
    expect(completeLocal).toHaveBeenCalledTimes(1);
  });

  it("answers explain with grounded evidence, coverage, and descend chips", async () => {
    seedPassages([
      "Tardigrades survive desiccation via cryptobiosis.",
      "In cryptobiosis, tardigrade metabolism nearly stops until water returns.",
      "Tardigrades also tolerate extreme radiation better than most animals."
    ]);
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about tardigrades"
    });
    expect(turn.intent).toBe("explain");
    expect(turn.answerMarkdown).toBeTruthy();
    expect(turn.grounding).not.toBeNull();
    const local = turn.coverage.tiers.find((tier) => tier.name === "local");
    expect(local?.searched).toBe(true);
    expect(local?.hits).toBeGreaterThan(0);
    expect(turn.descend.some((chip) => chip.surface === "reader")).toBe(true);
    expect(turn.descend.some((chip) => chip.surface === "auto-research")).toBe(true);
    expect(turn.steps.some((step) => step.kind === "retrieve" && step.status === "ok")).toBe(true);
    expect(turn.steps.some((step) => step.kind === "synthesize" && step.status === "ok")).toBe(true);
  });

  it("attaches explain turns to a Research Line with pins and glass-box events", async () => {
    seedPassages([
      "Tardigrades survive desiccation via cryptobiosis.",
      "In cryptobiosis, tardigrade metabolism nearly stops until water returns.",
      "Tardigrades also tolerate extreme radiation better than most animals."
    ]);
    const line = createResearchLine({ projectId: handle.projectId, title: "Concierge attach", goal: "coherence" });
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about tardigrades",
      researchLineId: line.line.id,
      pinRelated: true
    });
    expect(turn.researchLineId).toBe(line.line.id);
    expect(turn.lineDelta?.eventsLogged).toBeGreaterThan(0);
    expect(turn.lineDelta?.pinsAdded).toBeGreaterThan(0);
    const log = getResearchLine(line.line.id, "log") as { events: Array<{ kind: string }> };
    expect(log.events.some((event) => event.kind === "concierge_turn")).toBe(true);
  });

  it("resolves Research Line from working Claim and logs EO timeline", async () => {
    seedPassages([
      "Tardigrades survive desiccation via cryptobiosis.",
      "In cryptobiosis, tardigrade metabolism nearly stops until water returns."
    ]);
    const line = createResearchLine({ projectId: handle.projectId, title: "Claim line", goal: "eo" });
    const eo = createEpistemicObject({
      projectId: handle.projectId,
      title: "Working Claim",
      thesisText: "Tardigrades use cryptobiosis under drought",
      status: "speculative",
      researchLineId: line.line.id
    });
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about tardigrades",
      epistemicObjectId: eo.id
    });
    expect(turn.epistemicObjectId).toBe(eo.id);
    expect(turn.researchLineId).toBe(line.line.id);
    const timeline = getEpistemicObjectTimeline(eo.id);
    expect(timeline.events.some((event) => event.kind === "concierge_turn")).toBe(true);
  });

  it("offers escalation when explain coverage is thin", async () => {
    seedPassages([
      "Tardigrades survive desiccation via cryptobiosis."
    ]);
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Tell me about tardigrades"
    });
    expect(turn.intent).toBe("explain");
    expect(turn.escalation).toBeDefined();
    expect(turn.escalation?.topic).toContain("tardigrades");
  });

  it("returns a deterministic research plan with outline and descend chips", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Research perovskite solar cell stability"
    });
    expect(turn.intent).toBe("research");
    expect(turn.answerMarkdown).toContain("Research plan");
    expect(turn.answerMarkdown).toContain("plan only");
    expect(turn.grounding).toBeNull();
    expect(turn.outline?.nodes.length).toBeGreaterThan(0);
    expect(turn.descend.some((chip) => chip.surface === "auto-research")).toBe(true);
    expect(turn.steps.some((step) => step.kind === "research" && step.status === "ok")).toBe(true);
    expect(turn.webResearch?.querySubmitted).toBe("perovskite solar cell stability");
    expect(turn.coverage.tiers.find((tier) => tier.name === "web")?.searched).toBe(true);
  });

  it("refuses compare when the project has no evidence", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Compare lithium-ion and solid-state batteries"
    });
    expect(turn.intent).toBe("compare");
    expect(turn.answerMarkdown).toBeNull();
    expect(turn.refusal?.reason).toContain("failed");
    expect(turn.steps.some((step) => step.status === "failed")).toBe(true);
  });

  it("honors an explicit intent override", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "solid oxide fuel cells",
      intentOverride: "research"
    });
    expect(turn.intent).toBe("research");
    expect(turn.steps[0].label).toContain("override");
  });

  it("reports the omnidl tier as not attempted (capture broker pending) on navigate", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Show me the graph"
    });
    const omnidl = turn.coverage.tiers.find((tier) => tier.name === "omnidl");
    expect(omnidl?.searched).toBe(false);
    expect(omnidl?.note).toContain("capture broker pending");
  });

  it("probes OmniDL on research without claiming a capture search", async () => {
    const turn = await orchestrateConcierge({
      projectId: handle.projectId,
      input: "Research perovskite solar cell stability"
    });
    const omnidl = turn.coverage.tiers.find((tier) => tier.name === "omnidl");
    expect(omnidl?.searched).toBe(false);
    expect(omnidl?.note).not.toContain("capture broker pending");
    expect(omnidl?.note?.toLowerCase()).toMatch(/offline|reachable/);
    expect(turn.coverage.notAttempted).not.toContain("omnidl");
  });

  it("rejects invalid requests via the contract", async () => {
    await expect(orchestrateConcierge({ projectId: handle.projectId, input: "x" })).rejects.toThrow();
    await expect(orchestrateConcierge({ input: "valid question but no project" })).rejects.toThrow();
  });
});
