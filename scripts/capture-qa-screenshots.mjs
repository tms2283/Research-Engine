import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:8787";
const outputDir = path.resolve("output/qa");

async function ensureProject(page) {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
  if (await page.locator(".workspace").first().isVisible().catch(() => false)) return;
  const demo = page.getByRole("button", { name: /Try demo project/i });
  if (await demo.isVisible()) {
    await demo.click();
    await page.waitForSelector(".workspace", { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector(".toast"), { timeout: 10000 }).catch(() => {});
  }
}

async function capturePage(page, fileName) {
  await page.screenshot({ path: path.join(outputDir, fileName), fullPage: true });
  console.log(`Saved ${fileName}`);
}

async function capturePopulatedInsight(page, fileName) {
  await page.goto(`${baseUrl}/#insights`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Insight research prompt").fill(
    "What testable bridge connects the demo project's two domains, and what evidence would falsify it?"
  );
  await page.getByRole("button", { name: /Run proof-carrying breakthrough/i }).click();
  await page.locator(".epistemic-envelope").waitFor({ state: "visible", timeout: 90000 });
  await page.locator(".insight-results").evaluate((element) => { element.scrollTop = 0; });
  await page.evaluate(() => window.scrollTo(0, 0));
  await capturePage(page, fileName);
  await page.locator(".epistemic-envelope").screenshot({
    path: path.join(outputDir, fileName.replace(/\.png$/, "-envelope.png"))
  });
}

async function captureIntegrityLab(page, fileName) {
  await page.goto(`${baseUrl}/#insights`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".integrity-lab", { timeout: 30000 });
  await page.locator(".integrity-lab").evaluate((element) => {
    element.open = true;
    element.querySelectorAll(".integrity-instrument").forEach((instrument) => {
      instrument.open = true;
    });
  });
  await page.locator(".insight-controls").evaluate((element) => {
    element.style.overflow = "visible";
    element.style.height = "auto";
    element.style.maxHeight = "none";
  });
  await page.locator(".insight-layout").evaluate((element) => {
    element.style.height = "auto";
    element.style.minHeight = "0";
    element.style.overflow = "visible";
  });
  const methodSelect = page.locator(".integrity-instrument select").first();
  await methodSelect.selectOption("causal_effect_estimation");
  await page.waitForTimeout(300);
  const componentHeight = await page.locator(".integrity-lab").evaluate((element) => element.scrollHeight);
  const viewport = page.viewportSize();
  if (viewport && componentHeight > viewport.height) {
    await page.setViewportSize({ width: viewport.width, height: Math.min(componentHeight + 160, 6000) });
  }
  await page.locator(".integrity-lab").screenshot({ path: path.join(outputDir, fileName) });
  console.log(`Saved ${fileName}`);
}

async function capture() {
  fs.mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await ensureProject(desktop);
    await capturePage(desktop, "workbench-desktop-1440x900.png");

    const surfaces = [
      ["auto-research", "auto-research-desktop-1440x900.png"],
      ["insights", "insights-desktop-1440x900.png"],
      ["graph", "graph-desktop-1440x900.png"],
      ["learning", "learning-desktop-1440x900.png"],
      ["canvas", "canvas-desktop-1440x900.png"],
      ["agents", "agents-desktop-1440x900.png"]
    ];

    for (const [hash, fileName] of surfaces) {
      await desktop.goto(`${baseUrl}/#${hash}`, { waitUntil: "domcontentloaded" });
      await desktop.waitForTimeout(hash === "canvas" || hash === "graph" ? 3500 : 1500);
      await capturePage(desktop, fileName);
    }
    await captureIntegrityLab(desktop, "research-integrity-lab-desktop-1440x900.png");

    if (process.env.QA_RUN_INSIGHT === "1") {
      await capturePopulatedInsight(desktop, "insights-result-desktop-1440x900.png");
    }

    const mobile = await browser.newPage({ ...devices["Pixel 7"] });
    await ensureProject(mobile);
    await capturePage(mobile, "workbench-mobile-pixel7.png");

    await mobile.goto(`${baseUrl}/#auto-research`, { waitUntil: "domcontentloaded" });
    await mobile.waitForTimeout(1500);
    await capturePage(mobile, "auto-research-mobile-pixel7.png");

    await mobile.goto(`${baseUrl}/#insights`, { waitUntil: "domcontentloaded" });
    await mobile.waitForTimeout(1500);
    await capturePage(mobile, "insights-mobile-pixel7.png");
    await captureIntegrityLab(mobile, "research-integrity-lab-mobile-pixel7.png");

    if (process.env.QA_RUN_INSIGHT === "1") {
      await capturePopulatedInsight(mobile, "insights-result-mobile-pixel7.png");
    }

    console.log(`Saved QA screenshots to ${outputDir}`);
  } finally {
    await browser.close();
  }
}

capture().catch((error) => {
  console.error("QA screenshot capture failed:", error);
  process.exit(1);
});
