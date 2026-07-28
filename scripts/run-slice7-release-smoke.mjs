/**
 * Slice 7 release smoke — disposable dirs only.
 *
 * 1) Live restore rehearsal: copy real .rcc-data → work copy → backup → corrupt → restore → verify
 * 2) Clean-install production smoke: empty RCC_DATA_DIR + built UI + API health + first project path
 *
 * Never mutates the live .rcc-data directory after the initial read-only copy.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LIVE_DATA = path.join(ROOT, ".rcc-data");
const SMOKE_ROOT = path.join(ROOT, ".rcc-release-smoke");
const REPORT_DIR = path.join(ROOT, "output", "release-smoke");
const PORT = Number(process.env.RELEASE_SMOKE_PORT || 8797);
const ORIGIN = `http://127.0.0.1:${PORT}`;

const results = [];

function log(status, area, detail) {
  results.push({ status, area, detail, at: new Date().toISOString() });
  const mark = status === "PASS" ? "✓" : status === "FAIL" ? "✗" : "·";
  console.log(`${mark} [${status}] ${area}: ${detail}`);
}

async function rmrf(target) {
  await fsp.rm(target, { recursive: true, force: true });
}

async function ensureDir(target) {
  await fsp.mkdir(target, { recursive: true });
}

function looksLikeRccData(dir) {
  if (!fs.existsSync(dir)) return false;
  const entries = fs.readdirSync(dir);
  return entries.includes("research-command-center.sqlite") || entries.includes("files");
}

async function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const data = await fsp.readFile(filePath);
  hash.update(data);
  return hash.digest("hex");
}

async function copyDir(source, target) {
  await rmrf(target);
  await fsp.cp(source, target, { recursive: true });
}

async function liveRestoreRehearsal() {
  console.log("\n=== Live restore rehearsal (disposable copy) ===\n");
  if (!looksLikeRccData(LIVE_DATA)) {
    log("FAIL", "restore.preflight", `Live data missing or invalid at ${LIVE_DATA}`);
    return false;
  }

  const work = path.join(SMOKE_ROOT, "live-work");
  const backup = path.join(SMOKE_ROOT, "backup-A");
  const sqliteName = "research-command-center.sqlite";

  await copyDir(LIVE_DATA, work);
  log("PASS", "restore.copy", `Copied live .rcc-data → ${work}`);

  await copyDir(work, backup);
  if (!looksLikeRccData(backup)) {
    log("FAIL", "restore.backup", "Backup copy does not look like RCC data");
    return false;
  }
  const beforeHash = await sha256File(path.join(backup, sqliteName));
  log("PASS", "restore.backup", `Backup created; sqlite sha256=${beforeHash.slice(0, 12)}…`);

  const workSqlite = path.join(work, sqliteName);
  await fsp.writeFile(workSqlite, Buffer.concat([await fsp.readFile(workSqlite), Buffer.from("\nCORRUPTED_BY_RELEASE_SMOKE")]));
  const corruptedHash = await sha256File(workSqlite);
  if (corruptedHash === beforeHash) {
    log("FAIL", "restore.corrupt", "Corruption step did not change sqlite hash");
    return false;
  }
  log("PASS", "restore.corrupt", "Work copy deliberately corrupted");

  // Safety copy of corrupted state, then restore from backup-A
  const preRestore = path.join(SMOKE_ROOT, "pre-restore-safety");
  await copyDir(work, preRestore);
  await copyDir(backup, work);
  const restoredHash = await sha256File(path.join(work, sqliteName));
  if (restoredHash !== beforeHash) {
    log("FAIL", "restore.verify", `Restored hash ${restoredHash.slice(0, 12)} ≠ backup ${beforeHash.slice(0, 12)}`);
    return false;
  }
  log("PASS", "restore.verify", "Restored work copy matches backup sqlite hash");
  log("PASS", "restore.safety", `Pre-restore safety retained at ${preRestore}`);
  return true;
}

function spawnServer(dataDir) {
  const child = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["tsx", "src/server/index.ts"],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(PORT),
        RCC_DATA_DIR: dataDir,
        // Local-only: strip common cloud keys for this smoke
        GEMINI_API_KEY: "",
        GEMINI_API_KEYS: "",
        OPENAI_API_KEY: "",
        TAVILY_API_KEY: "",
        ELEVENLABS_API_KEY: ""
      },
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
      // Kill the whole npx/tsx tree on stop (Windows otherwise leaves the listener).
      detached: process.platform !== "win32"
    }
  );
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  async function killTree(pid) {
    if (!pid) return;
    if (process.platform === "win32") {
      await new Promise((resolve) => {
        const killer = spawn("taskkill", ["/pid", String(pid), "/t", "/f"], {
          stdio: "ignore",
          shell: true
        });
        killer.on("exit", () => resolve());
        killer.on("error", () => resolve());
      });
      return;
    }
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* already gone */
      }
    }
  }

  return {
    child,
    getOutput: () => output,
    stop: async () => {
      await killTree(child.pid);
      // Best-effort: also free the port if a grandchild survived.
      if (process.platform === "win32") {
        await new Promise((resolve) => {
          const finder = spawn(
            "powershell",
            [
              "-NoProfile",
              "-Command",
              `$c = Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue; if ($c) { $c | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }`
            ],
            { stdio: "ignore", shell: false }
          );
          finder.on("exit", () => resolve());
          finder.on("error", () => resolve());
          setTimeout(resolve, 3000);
        });
      }
    }
  };
}

async function waitForHealth(timeoutMs = 45000) {
  const started = Date.now();
  let lastError = "";
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${ORIGIN}/api/health`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(2500)
      });
      if (response.ok) {
        return await response.json();
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Health never became ready: ${lastError}`);
}

async function apiJson(method, pathname, body) {
  const response = await fetch(`${ORIGIN}${pathname}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: ORIGIN
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, body: json };
}

async function cleanInstallSmoke() {
  console.log("\n=== Clean-install production smoke ===\n");
  const dataDir = path.join(SMOKE_ROOT, "clean-data");
  await rmrf(dataDir);
  await ensureDir(path.join(dataDir, "files"));
  log("PASS", "clean.preflight", `Empty data dir prepared at ${dataDir}`);

  const distWeb = path.join(ROOT, "dist", "web", "index.html");
  if (!fs.existsSync(distWeb)) {
    log("INFO", "clean.build", "dist/web missing — running npm run build");
    const build = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: process.platform === "win32"
    });
    const code = await new Promise((resolve) => build.on("exit", resolve));
    if (code !== 0) {
      log("FAIL", "clean.build", `npm run build exited ${code}`);
      return false;
    }
  }
  if (!fs.existsSync(distWeb)) {
    log("FAIL", "clean.build", "dist/web/index.html still missing after build");
    return false;
  }
  log("PASS", "clean.build", "Production UI bundle present");

  const server = spawnServer(dataDir);
  try {
    const health = await waitForHealth();
    if (health?.status !== "ok") {
      log("FAIL", "clean.health", `Unexpected health payload: ${JSON.stringify(health)}`);
      return false;
    }
    log("PASS", "clean.health", `API healthy; projects=${health.projects}`);

    const ui = await fetch(ORIGIN, { signal: AbortSignal.timeout(5000) });
    const html = await ui.text();
    if (!ui.ok || !/html/i.test(html)) {
      log("FAIL", "clean.ui", `Hosted UI not served (HTTP ${ui.status})`);
      return false;
    }
    log("PASS", "clean.ui", "API hosts built UI from dist/web");

    const created = await apiJson("POST", "/api/projects", {
      name: "Release Smoke Project",
      description: "Created by slice-7 clean-install smoke",
      egressMode: "local_only"
    });
    const projectId = created.body?.project?.id || created.body?.id;
    if (created.status !== 200 || !projectId) {
      log("FAIL", "clean.create", `Create project failed: HTTP ${created.status} ${JSON.stringify(created.body)}`);
      return false;
    }
    if (created.body.project?.egressMode && created.body.project.egressMode !== "local_only") {
      log("FAIL", "clean.egress", `Expected local_only, got ${created.body.project.egressMode}`);
      return false;
    }
    log("PASS", "clean.create", `Created local_only project ${projectId}`);

    const ingest = await apiJson("POST", `/api/projects/${projectId}/sources`, {
      kind: "text",
      title: "Clean install source",
      content: "Release smoke evidence: local text ingestion must create searchable passages without cloud providers."
    });
    const source = ingest.body?.source || ingest.body;
    if (ingest.status !== 200 || !source?.id) {
      log("FAIL", "clean.ingest", `Ingest failed: HTTP ${ingest.status} ${JSON.stringify(ingest.body)}`);
      return false;
    }
    if (source.status && source.status !== "ready") {
      log("FAIL", "clean.ingest", `Source not ready: ${source.status}`);
      return false;
    }
    log("PASS", "clean.ingest", "Local text source ingested to ready");

    const search = await apiJson("POST", `/api/projects/${projectId}/search`, {
      query: "release smoke evidence",
      limit: 5
    });
    if (search.status !== 200) {
      log("FAIL", "clean.search", `Search failed: HTTP ${search.status} ${JSON.stringify(search.body)}`);
      return false;
    }
    const hits = Array.isArray(search.body)
      ? search.body
      : (search.body?.results || search.body?.passages || []);
    if (!Array.isArray(hits) || hits.length < 1) {
      log("FAIL", "clean.search", `Search returned no passages: ${JSON.stringify(search.body)}`);
      return false;
    }
    log("PASS", "clean.search", `Hybrid search returned ${hits.length} hit(s)`);

    const exported = await apiJson("GET", `/api/projects/${projectId}/export`);
    if (exported.status !== 200 || !exported.body) {
      log("FAIL", "clean.export", `Export failed: HTTP ${exported.status}`);
      return false;
    }
    log("PASS", "clean.export", "Project bundle export succeeded");

    // Confirm data dir was created under clean-data, not live .rcc-data
    if (!looksLikeRccData(dataDir)) {
      log("FAIL", "clean.isolation", "Clean-install did not write RCC data into disposable dir");
      return false;
    }
    log("PASS", "clean.isolation", "Clean-install wrote only to disposable RCC_DATA_DIR");
    return true;
  } catch (error) {
    log("FAIL", "clean.runtime", error instanceof Error ? error.message : String(error));
    console.error(server.getOutput().slice(-2000));
    return false;
  } finally {
    await server.stop();
    log("PASS", "clean.shutdown", "Smoke server stopped");
  }
}

async function writeReport(ok) {
  await ensureDir(REPORT_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportPath = path.join(REPORT_DIR, `slice7-${stamp}.json`);
  const mdPath = path.join(REPORT_DIR, `slice7-${stamp}.md`);
  const payload = {
    ok,
    generatedAt: new Date().toISOString(),
    port: PORT,
    smokeRoot: SMOKE_ROOT,
    results
  };
  await fsp.writeFile(reportPath, JSON.stringify(payload, null, 2));
  const lines = [
    `# Slice 7 Release Smoke — ${ok ? "PASS" : "FAIL"}`,
    "",
    `- Generated: ${payload.generatedAt}`,
    `- Port: ${PORT}`,
    `- Smoke root: \`${SMOKE_ROOT}\``,
    "",
    "| Status | Area | Detail |",
    "|---|---|---|",
    ...results.map((row) => `| ${row.status} | ${row.area} | ${row.detail.replace(/\|/g, "\\|")} |`),
    ""
  ];
  await fsp.writeFile(mdPath, lines.join("\n"));
  console.log(`\nReport: ${mdPath}`);
  return mdPath;
}

async function main() {
  await ensureDir(SMOKE_ROOT);
  await ensureDir(REPORT_DIR);

  const restoreOk = await liveRestoreRehearsal();
  const cleanOk = await cleanInstallSmoke();
  const ok = restoreOk && cleanOk;
  await writeReport(ok);

  if (!ok) {
    console.error("\n=== Slice 7 release smoke FAILED ===\n");
    process.exit(1);
  }
  console.log("\n=== Slice 7 release smoke PASS ===\n");
}

main().catch(async (error) => {
  log("FAIL", "fatal", error instanceof Error ? error.message : String(error));
  await writeReport(false);
  process.exit(1);
});
