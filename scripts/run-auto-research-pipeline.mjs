/**
 * Full Auto Research pipeline: demo project → outline → start run → poll → verify report artifact.
 */
const apiUrl = (() => {
  const base = process.env.QA_API_URL || "http://127.0.0.1:8787/api";
  return base.endsWith("/api") ? base : `${base.replace(/\/$/, "")}/api`;
})();

async function request(path, options = {}) {
  const res = await fetch(`${apiUrl}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || `${res.status} ${path}`);
  return body;
}

async function main() {
  console.log("=== Auto Research full pipeline ===\n");

  const demo = await request("/projects/demo", { method: "POST" });
  const projectId = demo.project.id;
  console.log(`✓ Demo project: ${demo.project.name} (${projectId})`);

  const outline = await request(`/projects/${projectId}/auto-research/outline`, {
    method: "POST",
    body: JSON.stringify({
      topic: "renewable energy policy",
      preset: "quick",
      smartMode: true
    })
  });

  const labels = outline.outline.nodes.map((n) => n.label);
  const hasPolicyBranch = labels.some((l) => /stakeholders|policy frameworks|research evidence/i.test(l));
  const hasProductBranch = labels.some((l) => /packaging|pricing|ingredients/i.test(l));
  console.log(`✓ Outline: ${labels.length} nodes`);
  console.log(`  Policy-adaptive: ${hasPolicyBranch ? "yes" : "NO"}`);
  console.log(`  Product branches absent: ${!hasProductBranch ? "yes" : "NO"}`);
  if (!hasPolicyBranch || hasProductBranch) {
    throw new Error("Outline is not topic-adaptive for policy topic");
  }

  const started = await request(`/projects/${projectId}/auto-research/runs`, {
    method: "POST",
    body: JSON.stringify({
      topic: "renewable energy policy",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "full",
      includeNodeIds: [],
      excludeNodeIds: [],
      customNodes: [],
      nodeOrder: [],
      nodeNotes: {},
      advanced: { depth: 1, breadth: 2, coverageThreshold: 0.99 }
    })
  });

  const runId = started.run.run.id;
  console.log(`✓ Started run ${runId} (${started.selectionSummary.selectedCount} branches)`);

  let status = "running";
  let steps = 0;
  let autoSteps = 0;
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const runsPayload = await request(`/projects/${projectId}/agents/runs`);
    const runList = Array.isArray(runsPayload) ? runsPayload : (runsPayload.runs || []).map((entry) => entry.run || entry);
    const match = runList.find((entry) => entry.id === runId);
    if (match) {
      status = match.status;
    }

    const artifactsPayload = await request(`/projects/${projectId}/artifacts`);
    const artifactList = Array.isArray(artifactsPayload) ? artifactsPayload : (artifactsPayload.artifacts || []);
    const reportReady = artifactList.some((a) => a.title?.startsWith("Auto Research:") && a.title.includes("renewable energy policy"));
    if (reportReady && status !== "completed") {
      status = "completed";
    }

    if (status === "completed" || status === "stopped" || status === "failed") break;
  }

  console.log(`✓ Run finished: status=${status}`);
  if (status !== "completed") throw new Error(`Run did not complete: ${status}`);

  const artifactsPayload = await request(`/projects/${projectId}/artifacts`);
  const artifactList = Array.isArray(artifactsPayload) ? artifactsPayload : (artifactsPayload.artifacts || []);
  const report = artifactList.find((a) => a.title?.startsWith("Auto Research:"));
  if (!report) throw new Error("No Auto Research report artifact found");

  console.log(`✓ Report artifact: ${report.title}`);
  console.log(`  Content length: ${(report.content || "").length} chars`);

  console.log("\n=== Pipeline PASS ===");
}

main().catch((err) => {
  console.error("\n✗ Pipeline FAILED:", err.message);
  process.exit(1);
});
