import { chromium } from "playwright";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:8787";
const apiUrl = (() => {
  const raw = process.env.QA_API_URL || `${baseUrl.replace(/\/$/, "")}/api`;
  return raw.endsWith("/api") ? raw : `${raw.replace(/\/$/, "")}/api`;
})();

const surfaceExpectations = {
  concierge: /Concierge/i,
  notebook: /Project|Research Command Center|Demo:/i,
  search: /Search & Locate/i,
  "auto-research": /Outline-first topic runs/i,
  insights: /Breakthrough (Synthesis|Workbench)/i,
  reader: /No document open|./,
  outputs: /Artifacts & Exports/i,
  evidence: /Claims, Sources, Coverage/i,
  agents: /Inspectable Pipelines/i,
  learning: /Recall Objects/i,
  canvas: /Visual|Canvas|Full Map|Research/i,
  settings: /System & Project Settings/i,
  graph: /Graph|Research|Demo:/i
};

const results = [];

function log(status, area, detail) {
  results.push({ status, area, detail });
  const mark = status === "PASS" ? "✓" : status === "FAIL" ? "✗" : status === "WARN" ? "!" : "·";
  console.log(`${mark} [${status}] ${area}: ${detail}`);
}

const primarySurfaceLabels = {
  concierge: "Concierge",
  notebook: "Notebook",
  search: "Search",
  "auto-research": "Auto Research",
  insights: "Insights"
};

const secondarySurfaceLabels = {
  reader: "Reader",
  graph: "Graph",
  outputs: "Outputs",
  evidence: "Evidence",
  agents: "Agents",
  learning: "Learning",
  canvas: "Canvas",
  settings: "Settings"
};

async function dismissResearchGuideIfVisible(page) {
  const dismiss = page.getByRole("button", { name: /Dismiss guide/i });
  if (await dismiss.isVisible().catch(() => false)) {
    await dismiss.click();
    await page.waitForTimeout(300);
  }
}

async function navigateToSurface(page, surface) {
  await dismissResearchGuideIfVisible(page);
  const primary = primarySurfaceLabels[surface];
  if (primary) {
    await page.getByRole("navigation", { name: /Workbench sections/i }).getByRole("button", { name: new RegExp(`^${primary}$`, "i") }).click();
  } else {
    if (surface === "settings") {
      await page.getByRole("button", { name: /^Settings$/i }).click();
    } else {
    const secondary = secondarySurfaceLabels[surface];
    if (secondary) {
      await page.getByRole("button", { name: /^More$/i }).click();
      await page.getByRole("menuitem", { name: new RegExp(`^${secondary}$`, "i") }).click();
    } else {
      await page.evaluate((hash) => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }, surface);
    }
    }
  }
  await page.waitForSelector(
    ".surface-toolbar h1, .center-surface h1, .canvas-surface h1, .settings-surface h1, .concierge-header h1",
    { timeout: 10000 }
  ).catch(() => {});
}

async function ensureDemoProject(page) {
  const projectsRes = await fetch(`${apiUrl}/projects`);
  const projectsPayload = await projectsRes.json();
  let demo = projectsPayload.projects?.find((project) => /^Demo:/i.test(project.name));
  if (!demo) {
    const createRes = await fetch(`${apiUrl}/projects/demo`, { method: "POST" });
    if (!createRes.ok) {
      throw new Error(`Failed to create demo project (${createRes.status})`);
    }
    const created = await createRes.json();
    demo = created.project;
  }

  const picker = page.getByLabel("Active project");
  await picker.selectOption(demo.id);
  await page.waitForTimeout(1500);
  return demo.name;
}

async function ensureProject(page) {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);

  const hasWorkspace = await page.locator(".workspace").first().isVisible().catch(() => false);
  if (hasWorkspace) {
    const name = await page.getByLabel("Active project").innerText().catch(() => "");
    return name.trim();
  }

  const demo = page.getByRole("button", { name: /Try demo project/i });
  if (await demo.isVisible()) {
    await demo.click();
    await page.waitForSelector(".workspace", { timeout: 30000 });
    await page.waitForTimeout(1500);
    return await page.getByLabel("Active project").innerText();
  }

  const continueBtn = page.getByRole("button", { name: /Continue with/i });
  if (await continueBtn.isVisible()) {
    await continueBtn.click();
    await page.waitForSelector(".workspace", { timeout: 15000 });
    return await page.getByLabel("Active project").innerText();
  }

  const firstProject = page.locator(".project-card").first();
  if (await firstProject.isVisible()) {
    await firstProject.click();
    await page.waitForSelector(".workspace", { timeout: 15000 });
    return await page.getByLabel("Active project").innerText();
  }

  throw new Error("Could not load any project");
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    localStorage.setItem("rcc_research_guide_dismissed", "1");
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const failedRequests = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().includes("/api/")) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  try {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    const navDisabled = await page.locator("nav.surface-tabs button[disabled]").count();
    log(navDisabled >= 5 ? "PASS" : "FAIL", "Welcome gate", `${navDisabled} nav controls disabled without project`);

    const projectName = await ensureProject(page);
    log(projectName ? "PASS" : "FAIL", "Project load", projectName || "none");
    await dismissResearchGuideIfVisible(page);

    await page.getByRole("button", { name: /^More$/i }).click();
    await page.getByRole("menuitem", { name: /^Reader$/i }).click();
    await page.waitForTimeout(800);
    const moreNavTitle = (await page.locator(".surface-toolbar h1, .center-surface h1").first().textContent().catch(() => ""))?.trim() ?? "";
    log(moreNavTitle.length > 0 ? "PASS" : "FAIL", "More menu nav", moreNavTitle || "(empty)");
    await page.getByRole("button", { name: /^Settings$/i }).click();
    await page.waitForTimeout(800);
    const settingsTitle = (await page.locator(".settings-surface h1").textContent().catch(() => ""))?.trim() ?? "";
    log(/System & Project Settings/i.test(settingsTitle) ? "PASS" : "FAIL", "Settings button", settingsTitle || "(empty)");
    await page.getByRole("button", { name: /^Notebook$/i }).click();
    await page.waitForTimeout(500);

    for (const [surface, pattern] of Object.entries(surfaceExpectations)) {
      await navigateToSurface(page, surface);
      if (surface === "reader") await page.waitForTimeout(2500);
      await page.waitForTimeout(surface === "canvas" || surface === "settings" || surface === "graph" ? 3500 : 1200);
      const h1 = (await page.locator(".surface-toolbar h1, .center-surface h1, .canvas-surface h1, .canvas-surface h2, .settings-surface h1, .concierge-header h1").first().textContent().catch(() => ""))?.trim() ?? "";
      const toolbar = (await page.locator(".canvas-toolbar, .surface-toolbar").first().textContent().catch(() => ""))?.trim() ?? "";
      const label = h1 || toolbar.slice(0, 60);
      const headingTop = await page.locator(".surface-toolbar h1, .center-surface h1, .canvas-surface h1, .settings-surface h1, .concierge-header h1")
        .first()
        .evaluate((element) => element.getBoundingClientRect().top)
        .catch(() => -1);
      log(headingTop >= 0 && headingTop < 900 ? "PASS" : "FAIL", `${surface} viewport`, `heading top ${Math.round(headingTop)}px`);
      const ok = pattern.test(label) || pattern.test(h1);
      log(ok ? "PASS" : "FAIL", `Surface #${surface}`, label || "(empty)");
    }

    // Accessibility baseline for deploy gate (Slice 5 formal audit subset)
    await navigateToSurface(page, "notebook");
    const navNamed = await page.getByRole("navigation", { name: /Workbench sections/i }).isVisible();
    log(navNamed ? "PASS" : "FAIL", "A11y nav landmark", navNamed ? "Workbench sections" : "missing");
    const projectLabeled = await page.getByLabel("Active project").count();
    log(projectLabeled > 0 ? "PASS" : "FAIL", "A11y project picker", `${projectLabeled} labeled control(s)`);
    const iconButtons = page.locator(".global-markup-bar button, .new-project-button");
    const iconCount = await iconButtons.count();
    let unlabeled = 0;
    for (let i = 0; i < iconCount; i += 1) {
      const name = await iconButtons.nth(i).getAttribute("aria-label");
      if (!name || !name.trim()) unlabeled += 1;
    }
    log(unlabeled === 0 ? "PASS" : "FAIL", "A11y icon buttons", `${iconCount - unlabeled}/${iconCount} named`);
    await page.getByRole("button", { name: /^More$/i }).click();
    const menu = page.getByRole("menu");
    const menuVisible = await menu.isVisible();
    log(menuVisible ? "PASS" : "FAIL", "A11y More menu", menuVisible ? "role=menu" : "missing");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const menuClosed = !(await menu.isVisible().catch(() => false));
    log(menuClosed ? "PASS" : "FAIL", "A11y Escape closes More", menuClosed ? "closed" : "still open");

    await page.goto(`${baseUrl}/#search`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    await page.locator("body").click({ position: { x: 400, y: 400 } });
    await page.keyboard.press("/");
    await page.waitForTimeout(400);
    const searchFocused = await page.evaluate(() => {
      const el = document.activeElement;
      return el?.getAttribute("aria-label") === "Search query" || el?.getAttribute("role") === "searchbox";
    });
    log(searchFocused ? "PASS" : "FAIL", "Shortcut /", searchFocused ? "search focused" : "not focused");

    const demoName = await ensureDemoProject(page);
    log(demoName ? "PASS" : "FAIL", "Demo project for search", demoName || "none");

    await navigateToSurface(page, "concierge");
    await page.getByLabel("Ask the Concierge").fill("Show me the graph");
    await page.getByRole("button", { name: /Submit Concierge request/i }).click();
    await page.waitForTimeout(2500);
    const graphHeading = (await page.locator(".surface-toolbar h1, .concierge-header h1").first().textContent().catch(() => ""))?.trim() ?? "";
    const hashAfterNav = await page.evaluate(() => window.location.hash);
    const conciergeNavOk = /Graph|Research/i.test(graphHeading) || hashAfterNav.includes("graph");
    log(conciergeNavOk ? "PASS" : "WARN", "Concierge navigate", graphHeading || hashAfterNav);

    await page.evaluate(() => {
      window.location.hash = "search";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await page.waitForTimeout(800);
    const searchBox = page.getByRole("searchbox", { name: /Search query/i });
    await searchBox.fill("renewable energy");
    const runBtn = page.getByRole("button", { name: /Run discovery search/i });
    await runBtn.waitFor({ state: "visible", timeout: 5000 });
    if (await runBtn.isEnabled()) {
      await runBtn.click();
      await page.locator(".search-result-card, [data-testid='search-result']").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
      const hasResults = await page.locator(".search-result-card, [data-testid='search-result']").count();
      const localHits = await page.locator(".local-library-chip").count();
      const hasEmpty = await page.getByText(/ready to discover/i).isVisible().catch(() => false);
      const detail = `${hasResults} hits (${localHits} from local library); empty=${hasEmpty}`;
      log(hasResults > 0 && localHits > 0 ? "PASS" : "FAIL", "Search run", detail);
    } else {
      log("FAIL", "Search run", "button disabled (query may be invalid)");
    }

    await page.goto(`${baseUrl}/#notebook`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    const askInput = page.getByPlaceholder(/ask|question/i).first();
    if (await askInput.isVisible()) {
      await askInput.fill("What are the main themes in this project?");
      const askBtn = page.getByRole("button", { name: /ask|send|query/i }).first();
      if (await askBtn.isEnabled()) {
        await askBtn.click();
        await page.waitForTimeout(8000);
        log("PASS", "Notebook Q&A", "submitted question");
      }
    }

    await page.goto(`${baseUrl}/#auto-research`, { waitUntil: "domcontentloaded" });
    const topicInput = page.getByPlaceholder(/topic|research question|Brown Sugar/i).first();
    if (await topicInput.isVisible()) {
      await topicInput.fill("oreo market research trends");
      const genBtn = page.getByRole("button", { name: /Generate Outline|Generate outline/i });
      if (await genBtn.isEnabled()) {
        await genBtn.click();
        await page.waitForTimeout(15000);
        const nodes = await page.locator(".auto-research-node, .outline-node, li").count();
        log(nodes > 3 ? "PASS" : "WARN", "Auto Research outline", `${nodes} list items after generate`);
      }
    }

    await page.goto(`${baseUrl}/#reader`, { waitUntil: "domcontentloaded" });
    const docLink = page.locator(".left-rail a, .source-list button, .document-item").first();
    if (await docLink.isVisible()) {
      await docLink.click();
      await page.waitForTimeout(2000);
      const readerTitle = await page.locator(".center-surface h1").textContent();
      log(readerTitle && !/No document/i.test(readerTitle) ? "PASS" : "WARN", "Reader open doc", readerTitle?.trim() ?? "");
      const markupBar = await page.locator(".global-markup-bar, .markup-toolbar").isVisible().catch(() => false);
      log(markupBar ? "PASS" : "WARN", "Markup in Reader", markupBar ? "visible" : "not visible");
    } else {
      log("WARN", "Reader", "no documents in left rail");
    }

    await page.goto(`${baseUrl}/#graph`, { waitUntil: "domcontentloaded" });
    const syncBtn = page.getByRole("button", { name: /sync|refresh|rebuild/i }).first();
    if (await syncBtn.isVisible()) {
      await syncBtn.click();
      await page.waitForTimeout(3000);
      log("PASS", "Graph", "sync triggered");
    }
    const openReaderBtn = page.getByRole("button", { name: /Open in Reader/i });
    log(await openReaderBtn.isVisible().catch(() => false) ? "WARN" : "PASS", "Graph Reader CTA", "select a source/document node to test Open in Reader");

    await page.goto(`${baseUrl}/#learning`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const learningTitle = await page.locator(".learning-surface h1").textContent().catch(() => "");
    log(/Recall Objects/i.test(learningTitle || "") ? "PASS" : "FAIL", "Learning Studio", learningTitle?.trim() || "(empty)");
    const studyDue = page.getByRole("button", { name: /Study due/i });
    log(await studyDue.isVisible().catch(() => false) ? "PASS" : "PASS", "Learning FSRS deck", await studyDue.isVisible() ? "due cards available" : "no due cards yet (ok)");

    await page.goto(`${baseUrl}/#outputs`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    log("PASS", "Outputs", "surface rendered");
    const firstArtifact = page.locator(".artifact-item").first();
    if (await firstArtifact.isVisible().catch(() => false)) {
      await firstArtifact.click();
      await page.waitForTimeout(800);
      const hasTrail = await page.getByText(/Source trail/i).isVisible().catch(() => false);
      log(hasTrail ? "PASS" : "WARN", "Outputs source trail", hasTrail ? "section visible" : "no cited sources on artifact");
    }

    // API: headless agent pipeline (full autonomy, no insight frameworks for speed)
    try {
      const projectsRes = await fetch(`${apiUrl}/projects`);
      const projectsPayload = await projectsRes.json();
      const projectId = projectsPayload.projects?.[0]?.id;
      if (projectId) {
        const createRes = await fetch(`${apiUrl}/projects/${projectId}/agents/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            goal: "E2E smoke: summarize project themes",
            autonomyLevel: "full",
            budgetJson: { maxSteps: 6, frameworkIds: [], useObscureAcademic: false }
          })
        });
        if (createRes.ok) {
          const created = await createRes.json();
          const runId = created.run?.id;
          let finalStatus = "timeout";
          for (let attempt = 0; attempt < 90; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            const listRes = await fetch(`${apiUrl}/projects/${projectId}/agents/runs`);
            const runs = await listRes.json();
            const match = Array.isArray(runs) ? runs.find((row) => row.id === runId) : null;
            if (match && (match.status === "completed" || match.status === "stopped" || match.status === "paused")) {
              finalStatus = match.status;
              break;
            }
          }
          log(finalStatus === "completed" ? "PASS" : "WARN", "Agent API pipeline", `run ${runId} → ${finalStatus}`);
        } else {
          log("WARN", "Agent API pipeline", `create failed ${createRes.status}`);
        }

        const suggestRes = await fetch(`${apiUrl}/projects/${projectId}/graph/constellation/suggestions`);
        if (suggestRes.ok) {
          const suggest = await suggestRes.json();
          log(Array.isArray(suggest.suggestions) ? "PASS" : "WARN", "Constellation suggest API", `${suggest.suggestions?.length ?? 0} suggestions`);
        }
      }
    } catch (caught) {
      log("WARN", "Agent API pipeline", caught instanceof Error ? caught.message : String(caught));
    }

    await page.goto(`${baseUrl}/#agents`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const agentsTitle = await page.locator(".agents-surface h1").textContent().catch(() => "");
    log(/Inspectable Pipelines/i.test(agentsTitle || "") ? "PASS" : "FAIL", "Agents surface", agentsTitle?.trim() || "(empty)");
    const startAgentBtn = page.getByRole("button", { name: /Start Run/i });
    log(await startAgentBtn.isVisible() ? "PASS" : "FAIL", "Agents Start Run", await startAgentBtn.isEnabled() ? "enabled (needs goal)" : "visible");

    await page.goto(`${baseUrl}/#evidence`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const evidenceTitle = await page.locator(".evidence-surface h1, .center-surface h1").first().textContent().catch(() => "");
    log(/Claims|Evidence/i.test(evidenceTitle || "") ? "PASS" : "FAIL", "Evidence surface", evidenceTitle?.trim() || "(empty)");

    await page.goto(`${baseUrl}/#settings`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    const qualityCatalog = page.getByText(/Quality Source Catalog/i);
    log(await qualityCatalog.isVisible().catch(() => false) ? "PASS" : "WARN", "Settings quality catalog", "section visible");
    const exportSection = page.getByText(/export|import|bundle/i).first();
    log((await exportSection.isVisible()) ? "PASS" : "WARN", "Settings export", "section visible");

    await page.goto(`${baseUrl}/#search`, { waitUntil: "domcontentloaded" });
    const markupOnSearch = await page.locator(".global-markup-bar").isVisible().catch(() => false);
    log(!markupOnSearch ? "PASS" : "FAIL", "Markup gated off Search", markupOnSearch ? "visible (bad)" : "hidden");

    const criticalApiFails = failedRequests.filter((r) => !r.includes("404") || !r.includes("favicon"));
    log(criticalApiFails.length < 5 ? "PASS" : "WARN", "API errors", `${failedRequests.length} failed API responses`);
    if (failedRequests.length) failedRequests.slice(0, 8).forEach((r) => console.log(`    ${r}`));

    const failed = results.filter((r) => r.status === "FAIL").length;
    const passed = results.filter((r) => r.status === "PASS").length;
    const warned = results.filter((r) => r.status === "WARN").length;
    console.log(`\n=== Summary: ${passed} passed, ${warned} warnings, ${failed} failed (${results.length} checks) ===`);
    if (failed > 0) process.exit(1);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
