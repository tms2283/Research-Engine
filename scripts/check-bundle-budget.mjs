import fs from "node:fs/promises";
import path from "node:path";

const DIST_ASSETS = path.resolve(process.cwd(), "dist", "web", "assets");
const MAX_TOTAL_JS_KB = Number(process.env.BUNDLE_MAX_TOTAL_JS_KB || 900);
// The provenance-first integrity instruments intentionally add a compact set of
// native-method, forecast, and verification states. Keep the post-feature cap
// tight (compiled CSS is currently ~82.5 KiB / ~17 KiB gzip) while allowing
// those user-facing controls instead of hiding them behind raw JSON.
const MAX_TOTAL_CSS_KB = Number(process.env.BUNDLE_MAX_TOTAL_CSS_KB || 88);
const MAX_SINGLE_CHUNK_KB = Number(process.env.BUNDLE_MAX_SINGLE_CHUNK_KB || 500);

function toKb(bytes) {
  return bytes / 1024;
}

async function main() {
  const entries = await fs.readdir(DIST_ASSETS, { withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  const stats = await Promise.all(
    files.map(async (file) => {
      const absolute = path.join(DIST_ASSETS, file);
      const stat = await fs.stat(absolute);
      return { file, bytes: stat.size };
    })
  );

  const jsFiles = stats.filter((item) => item.file.endsWith(".js"));
  const cssFiles = stats.filter((item) => item.file.endsWith(".css"));
  const totalJsKb = toKb(jsFiles.reduce((sum, item) => sum + item.bytes, 0));
  const totalCssKb = toKb(cssFiles.reduce((sum, item) => sum + item.bytes, 0));
  const largestChunk = [...stats].sort((a, b) => b.bytes - a.bytes)[0];
  const largestChunkKb = largestChunk ? toKb(largestChunk.bytes) : 0;

  const failures = [];
  if (totalJsKb > MAX_TOTAL_JS_KB) failures.push(`Total JS ${totalJsKb.toFixed(1)}KB > ${MAX_TOTAL_JS_KB}KB`);
  if (totalCssKb > MAX_TOTAL_CSS_KB) failures.push(`Total CSS ${totalCssKb.toFixed(1)}KB > ${MAX_TOTAL_CSS_KB}KB`);
  if (largestChunkKb > MAX_SINGLE_CHUNK_KB) failures.push(`Largest chunk ${largestChunk?.file} (${largestChunkKb.toFixed(1)}KB) > ${MAX_SINGLE_CHUNK_KB}KB`);

  console.log(`Bundle budget report:
  total JS: ${totalJsKb.toFixed(1)}KB (limit ${MAX_TOTAL_JS_KB}KB)
  total CSS: ${totalCssKb.toFixed(1)}KB (limit ${MAX_TOTAL_CSS_KB}KB)
  largest chunk: ${largestChunk?.file || "n/a"} ${largestChunkKb.toFixed(1)}KB (limit ${MAX_SINGLE_CHUNK_KB}KB)`);

  if (failures.length) {
    console.error("Bundle budget check failed:");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
