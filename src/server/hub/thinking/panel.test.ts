import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import type { SearchResult } from "../../../shared/types";
import { createApp } from "../../app";
import { setupTestDb, type TestDbHandle } from "../../db/test-harness";
import { ingestSource } from "../ingestion";
import { getMethodDescriptor } from "./methodRegistry";
import { getMethodRun } from "./methodRunLedger";
import {
  adjudicatePanel,
  buildDialecticPhasePrompt,
  buildPresentationPrompt,
  buildSingleLensPrompt,
  classifyQuestion,
  memberMatters,
  missingOutputSections,
  parseModelAdjudication,
  renderAdjudicationForDepth,
  roleProcedure,
  selectPanel,
  type QuestionShape
} from "./panelPlan";
import { runDialecticProtocol, runThinkingPanel, type LensSynthesizerInput } from "./panelRunner";

function passage(id: string): SearchResult {
  return {
    passageId: id,
    sourceId: `src_${id}`,
    documentId: `doc_${id}`,
    title: id,
    content: `Evidence about ${id} that is long enough to cite in a panel.`,
    score: 1,
    reason: "hybrid"
  };
}

describe("thinking panel plan", () => {
  it("picks a closed panel from the question and refuses an unknown method", () => {
    expect(classifyQuestion("Is this claim supported by the sources?")).toBe("support_check");
    expect(classifyQuestion("What is the corpus not saying?")).toBe("coverage_gap");
    expect(classifyQuestion("What would change the field if it survived?")).toBe("breakthrough");
    expect(classifyQuestion("Whose view is being flattened?")).toBe("neglected_view");
    expect(classifyQuestion("What causes this pattern?")).toBe("causation");
    expect(classifyQuestion("What does this literature show when taken together?")).toBe("literature");

    const support = selectPanel({ shape: "support_check" });
    expect(support.execute.map((method) => method.id)).toEqual(["red_team", "socratic", "first_principles"]);
    expect(support.execute.some((method) => method.id === "breakthrough_lens")).toBe(false);
    expect(support.structuredOnly.map((method) => method.id)).toEqual([
      "formal_argument_analysis",
      "evidence_certainty"
    ]);

    const literature = selectPanel({ shape: "literature" });
    expect(literature.execute.map((method) => method.id)).toEqual(["temporal_layers", "dialectical"]);
    expect(literature.structuredOnly.some((method) => method.id === "meta_analysis")).toBe(true);

    expect(() => selectPanel({ question: "Anything at all here", methodIds: ["not_a_method"] }))
      .toThrow(/Unknown thinking method: not_a_method/);
    expect(() => selectPanel({ shape: "nope" as QuestionShape })).toThrow(/Unknown question shape/);
  });

  it("treats a missing section as an unfinished angle and keeps depth off the adjudication", () => {
    expect(missingOutputSections("## Attacks\nonly one section", ["Target Claims", "Attacks"])).toEqual(["Target Claims"]);
    expect(memberMatters(
      "same text that is definitely long enough here",
      ["same text that is definitely long enough here"]
    )).toBe(false);
    expect(memberMatters("a unique attack that is long enough to count", ["some other member"])).toBe(true);

    const adjudication = adjudicatePanel([
      { methodId: "red_team", complete: true, missingSections: [], markdown: "attack text long enough", fingerprint: "a" },
      { methodId: "steel_man", complete: true, missingSections: [], markdown: "repair text long enough", fingerprint: "b" },
      { methodId: "socratic", complete: false, missingSections: ["Key Questions"], markdown: "", fingerprint: "c" }
    ]);
    expect(adjudication.status).toBe("unresolved");
    expect(adjudication.verification).toBe("not_run");
    expect(adjudication.follows).toEqual([]);
    expect(adjudication.dissent).toBe(true);
    expect(adjudication.incompleteMethodIds).toEqual(["socratic"]);

    const before = structuredClone(adjudication);
    const rendered = renderAdjudicationForDepth(adjudication, "socratic");
    expect(rendered.adjudication).toEqual(before);
    expect(rendered.presentation).toContain("Presentation only (socratic)");
    expect(rendered.presentation).toContain("does not change follows");

    const parsed = parseModelAdjudication(
      "The claim is verified.\n## Follows\nred_team\n## Overrules\nsteel_man\n",
      ["red_team", "steel_man"]
    );
    expect(parsed.complete).toBe(true);
    expect(parsed.follows).toEqual(["red_team"]);
    expect(parsed.overrules).toEqual(["steel_man"]);
    expect(parsed.verification).toBe("not_run");
    expect(parseModelAdjudication("The claim is verified.", ["red_team"]).complete).toBe(false);
  });

  it("keeps one lens in each prompt and separates audience from method", () => {
    const method = getMethodDescriptor("red_team");
    expect(method).toBeTruthy();
    const prompt = buildSingleLensPrompt({
      question: "Is this supported?",
      method: method!,
      passageBlock: "[S1] alpha"
    });
    expect(prompt).toContain("(red_team)");
    expect(prompt).not.toContain("AUDIENCE DEPTH");
    expect(prompt).not.toContain("breakthrough_lens");
    expect(prompt).not.toContain("Steel Man");

    const presentation = buildPresentationPrompt("Explain the claim", "analogy", "[S1] alpha");
    expect(presentation).toContain("PRESENTATION ONLY");
    expect(presentation).toContain("not the Analogical Bridge method");

    const thesis = buildDialecticPhasePrompt({
      question: "Compare the accounts",
      phaseId: "dialectic_thesis",
      passageBlock: "[S1] alpha"
    });
    const synthesis = buildDialecticPhasePrompt({
      question: "Compare the accounts",
      phaseId: "dialectic_synthesis",
      passageBlock: "[S1] alpha",
      priorMarkdown: ["## Thesis\nMemory is reconstructive."]
    });
    expect(thesis).not.toContain("PRIOR PHASES");
    expect(synthesis).toContain("Memory is reconstructive");
    expect(synthesis).toContain("Residual Uncertainty");

    expect(roleProcedure("skeptic")).toEqual({ kind: "framework", frameworkId: "red_team" });
    expect(roleProcedure("structurer")).toEqual({ kind: "framework", frameworkId: "first_principles" });
    expect(roleProcedure("explainer").kind).toBe("presentation");
    expect(roleProcedure("visualizer").kind).toBe("topology");
    expect(roleProcedure("synthesizer").kind).toBe("panel");
    expect(roleProcedure("scout").kind).toBe("retrieval");
  });
});

describe("thinking panel runner", () => {
  it("runs each lens as its own call and leaves the adjudication unresolved", async () => {
    const calls: LensSynthesizerInput[] = [];
    const result = await runThinkingPanel({
      projectId: "project_panel",
      prompt: "Whose view is being flattened in these passages?",
      shape: "neglected_view",
      depthMode: "expert"
    }, {
      persist: false,
      passages: [passage("a"), passage("b")],
      synthesize: async (input) => {
        calls.push(input);
        const methodId = input.frameworkIds[0];
        const markdown = methodId === "steel_man"
          ? "## Weak Position\nA minority reading.\n## Steel-Manned Version\nThe reading is stronger than the summary.\n## Evaluation\nIt still lacks a direct passage."
          : "## Dominant View\nThe usual summary.\n## Inversion\nThe opposite can be stated from the same passages.\n## Evidence For/Against\n[S1] versus [S2].\n## Verdict\nThe inversion is not established.";
        return { id: `ins_${methodId}`, markdown, passageIds: ["a", "b"] };
      }
    });

    expect(calls.map((call) => call.frameworkIds)).toEqual([["steel_man"], ["inversion"]]);
    expect(calls.every((call) => !call.prompt.includes("AUDIENCE DEPTH"))).toBe(true);
    expect(result.status).toBe("panel");
    expect(result.members.map((member) => member.status)).toEqual(["completed", "completed"]);
    expect(result.members.every((member) => member.matters)).toBe(true);
    expect(result.adjudication.verification).toBe("not_run");
    expect(result.adjudication.follows).toEqual([]);
    expect(result.adjudication.dissent).toBe(true);
    expect(result.presentation).toContain("Presentation only (expert)");
    expect(result.adjudicatorPrompt).toContain("steel_man");
    expect(result.adjudicatorPrompt).toContain("inversion");
    expect(result.adjudicatorPrompt).not.toContain("AUDIENCE DEPTH");
    expect(result.adjudicatorPrompt).toContain("Do not declare the claim verified");
    expect(result.methodRunId).toBeNull();
  });

  it("delegates breakthrough and does not imitate a native scientific method", async () => {
    let calls = 0;
    const synthesize = async () => {
      calls += 1;
      return { id: "unused", markdown: "", passageIds: [] };
    };
    const delegated = await runThinkingPanel({
      projectId: "project_panel",
      prompt: "What would change the field if it survived?",
      shape: "breakthrough"
    }, { persist: false, synthesize });
    expect(delegated.status).toBe("delegate");
    expect(delegated.delegateMethodId).toBe("breakthrough_mode");
    expect(calls).toBe(0);

    const causal = await runThinkingPanel({
      projectId: "project_panel",
      prompt: "What causes this pattern in the sources?",
      shape: "causation"
    }, {
      persist: false,
      passages: [passage("a")],
      synthesize: async (input) => {
        calls += 1;
        expect(input.frameworkIds).toEqual(["causal_chain"]);
        return {
          id: "chain",
          markdown: "## Primary Chains\nA to B [S1].\n## Alternative Paths\nNone stated.\n## Weakest Links\nThe middle hop.",
          passageIds: ["a"]
        };
      }
    });
    expect(calls).toBe(1);
    expect(causal.members.find((member) => member.methodId === "causal_dag_analysis")?.status).toBe("needs_structured_input");
    expect(causal.members.find((member) => member.methodId === "causal_effect_estimation")?.status).toBe("needs_structured_input");
    expect(causal.members.find((member) => member.methodId === "causal_chain")?.status).toBe("completed");
  });

  it("runs the dialectic as three passes and refuses to verify", async () => {
    const prompts: string[] = [];
    const result = await runDialecticProtocol({
      projectId: "project_panel",
      prompt: "Compare the two accounts of memory."
    }, {
      persist: false,
      passages: [passage("a"), passage("b")],
      synthesize: async (input) => {
        prompts.push(input.prompt);
        expect(input.frameworkIds).toEqual(["dialectical"]);
        const phase = input.prompt.includes("PHASE: dialectic_thesis")
          ? "thesis"
          : input.prompt.includes("PHASE: dialectic_antithesis")
            ? "antithesis"
            : "synthesis";
        const markdown = phase === "thesis"
          ? "## Thesis\nMemory is reconstructive [S1]."
          : phase === "antithesis"
            ? "## Antithesis\nMemory is a stable store [S2]."
            : "## Synthesis\nThe passes cite different passages.\n## Residual Uncertainty\nThe passages do not settle which mechanism dominates.";
        return { id: phase, markdown, passageIds: ["a", "b"] };
      }
    });

    expect(result.phases.map((phase) => phase.id)).toEqual([
      "dialectic_thesis",
      "dialectic_antithesis",
      "dialectic_synthesis"
    ]);
    expect(result.phases.every((phase) => phase.complete)).toBe(true);
    expect(result.verification).toBe("not_run");
    expect(prompts[0]).not.toContain("PRIOR PHASES");
    expect(prompts[2]).toContain("Memory is reconstructive");
    expect(prompts[2]).toContain("Memory is a stable store");
  });

  it("marks a local lens incomplete when its required sections are absent and stores the run", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Panel source",
        content: "A stored passage about memory reconsolidation and a rival account of memory as a stable store."
      });
      const result = await runThinkingPanel({
        projectId: handle.projectId,
        prompt: "Whose view of memory is being flattened?",
        shape: "neglected_view",
        depthMode: "student"
      });
      expect(result.members.map((member) => member.methodId)).toEqual(["steel_man", "inversion"]);
      expect(result.members.every((member) => member.status === "incomplete")).toBe(true);
      expect(result.adjudication.verification).toBe("not_run");
      expect(result.presentation).toContain("Presentation only (student)");
      expect(result.methodRunId).toBeTruthy();
      const stored = getMethodRun(result.methodRunId!);
      expect(stored.methods).toContain("steel_man");
      expect(stored.methods).toContain("inversion");
      expect(stored.outputs).toMatchObject({ adjudication: { verification: "not_run" } });
    } finally {
      handle.cleanup();
    }
  });

  it("counts a duplicate topology view as costume", async () => {
    const handle = setupTestDb();
    try {
      const result = await runThinkingPanel({
        projectId: handle.projectId,
        prompt: "What is missing from this map of the field?",
        methodIds: ["structural_gap_scan", "bridge_centrality"]
      }, { persist: false, passages: [passage("a")] });
      const gap = result.members.find((member) => member.methodId === "structural_gap_scan");
      const bridge = result.members.find((member) => member.methodId === "bridge_centrality");
      expect(gap?.status).toBe("completed");
      expect(bridge?.status).toBe("completed");
      expect(gap?.matters).toBe(true);
      expect(bridge?.matters).toBe(false);
      expect(bridge?.markdown).not.toContain("Structural Gaps");
    } finally {
      handle.cleanup();
    }
  });
});

describe("thinking panel route", { timeout: 30000 }, () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("delegates breakthrough on the panel route", async () => {
    handle = setupTestDb();
    const server = await listen();
    try {
      const response = await request(server.baseUrl, "POST", `/api/projects/${handle.projectId}/thinking/panel`, {
        prompt: "What would change the field if this survived?",
        shape: "breakthrough"
      });
      expect(response.status).toBe(200);
      expect(response.text).toContain("breakthrough_mode");
      expect(response.text).toContain("\"status\":\"delegate\"");
    } finally {
      await server.close();
    }
  });
});

function listen(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createApp().listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not resolve the test server address."));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, fail) => server.close((error) => (error ? fail(error) : done())))
      });
    });
    server.on("error", reject);
  });
}

function request(baseUrl: string, method: string, pathname: string, payload?: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const url = new URL(pathname, baseUrl);
    const req = http.request({
      method,
      hostname: url.hostname,
      port: Number(url.port),
      path: url.pathname,
      headers: {
        "content-type": "application/json",
        ...(body ? { "content-length": Buffer.byteLength(body) } : {})
      }
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on("end", () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}
