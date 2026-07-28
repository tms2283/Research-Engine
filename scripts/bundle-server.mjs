import * as esbuild from "esbuild";
import { builtinModules } from "node:module";

async function build() {
  console.log("Building server bundle...");
  try {
    await esbuild.build({
      entryPoints: ["src/server/index.ts"],
      bundle: true,
      platform: "node",
      target: "node20",
      format: "cjs", // Runnable by Node and compatible with CommonJS-only server dependencies.
      outfile: "dist/server.cjs",
      external: [
        ...builtinModules,
        "node:sqlite",
        "better-sqlite3",
        "pdf-parse",
        "mammoth",
        "csv-parse",
        "csv-parse/sync",
        "cheerio",
        "express",
        "cors",
        "dotenv",
        "playwright",
        "playwright-core",
        "chromium-bidi"
      ],
      loader: {
        ".ts": "ts"
      },
      logLevel: "info"
    });
    console.log("Server bundle complete: dist/server.cjs");
  } catch (error) {
    console.error("Build failed:", error);
    process.exit(1);
  }
}

build();
