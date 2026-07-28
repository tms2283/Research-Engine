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

async function capture() {
  fs.mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await ensureProject(desktop);
    await capturePage(desktop, "workbench-desktop-1440x900.png");

    const surfaces = [
      ["auto-research", "auto-research-desktop-1440x900.png"],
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

    const mobile = await browser.newPage({ ...devices["Pixel 7"] });
    await ensureProject(mobile);
    await capturePage(mobile, "workbench-mobile-pixel7.png");

    await mobile.goto(`${baseUrl}/#auto-research`, { waitUntil: "domcontentloaded" });
    await mobile.waitForTimeout(1500);
    await capturePage(mobile, "auto-research-mobile-pixel7.png");

    console.log(`Saved QA screenshots to ${outputDir}`);
  } finally {
    await browser.close();
  }
}

capture().catch((error) => {
  console.error("QA screenshot capture failed:", error);
  process.exit(1);
});
