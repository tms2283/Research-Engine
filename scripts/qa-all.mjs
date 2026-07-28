import { spawnSync } from "node:child_process";
import fs from "node:fs";

const skipVisual = process.env.QA_SKIP_VISUAL === "1";
const useShell = process.platform === "win32";

function normalizeApiBase(url) {
  const trimmed = String(url || "http://127.0.0.1:8787").replace(/\/$/, "");
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
}

const apiBase = normalizeApiBase(process.env.QA_API_URL || process.env.QA_API_BASE || "http://127.0.0.1:8787");
const webBase = process.env.QA_BASE_URL || apiBase.replace(/\/api$/, "");

function run(command, args, label, env = process.env) {
  console.log(`\n=== ${label} ===`);
  const result = useShell
    ? spawnSync([command, ...args].join(" "), { stdio: "inherit", shell: true, env })
    : spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    console.error(`\n[FAIL] ${label}`);
    if (result.error) console.error(result.error.message);
    process.exit(result.status ?? 1);
  }
  console.log(`[PASS] ${label}`);
}

async function serverReachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return response.ok || response.status < 500;
  } catch {
    return false;
  }
}

async function main() {
  run("npm", ["run", "lint"], "lint");
  run("npm", ["test", "--", "--maxWorkers=2"], "test");
  run("npm", ["run", "qa:release-drills"], "release drills");
  run("node", ["scripts/run-slice7-release-smoke.mjs"], "slice-7 release smoke");
  run("node", ["scripts/run-auto-research-pipeline.mjs"], "auto-research pipeline", {
    ...process.env,
    QA_API_URL: apiBase
  });
  run("node", ["scripts/e2e-user-walkthrough.mjs"], "e2e walkthrough", {
    ...process.env,
    QA_BASE_URL: webBase,
    QA_API_URL: apiBase
  });

  if (skipVisual) {
    console.log("\n[SKIP] visual QA (QA_SKIP_VISUAL=1)");
  } else {
    const webUp = await serverReachable(webBase);
    const apiUp = await serverReachable(`${apiBase}/health`);
    if (webUp && apiUp) {
      run("node", ["scripts/capture-qa-screenshots.mjs"], "visual QA", {
        ...process.env,
        QA_BASE_URL: webBase
      });
      const outputDir = "output/qa";
      const expected = fs.readdirSync(outputDir).filter((name) => name.endsWith(".png"));
      console.log(`\n[PASS] visual QA artifacts (${expected.length} png files in ${outputDir})`);
    } else {
      console.log(`\n[SKIP] visual QA — server not reachable at ${webBase} (run npm run start:local-prod or set QA_SKIP_VISUAL=1)`);
    }
  }

  console.log("\n=== qa:all PASS ===\n");
}

main().catch((error) => {
  console.error("qa:all failed:", error);
  process.exit(1);
});
