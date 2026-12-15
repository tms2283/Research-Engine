import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PORT, ensureDataDirs } from "./config";
import { getDb } from "./db/index";
import { createApp } from "./app";
import { bootstrapEmbeddingProvider } from "./hub/embeddings";
import { startBackgroundJobProcessor } from "./hub/jobs";
import { startWatchlistScheduler } from "./hub/locatorWatchlists";

ensureDataDirs();
getDb();
void bootstrapEmbeddingProvider().then((provider) => {
  console.log(`Embedding provider active: ${provider}`);
});
startBackgroundJobProcessor();
startWatchlistScheduler();

const app = createApp();

const isPackaged = (process as any).pkg !== undefined;
const webDistDir = isPackaged 
  ? path.join("/", "snapshot", "research-workbench-v2", "dist", "web")
  : path.resolve(process.cwd(), "dist/web");

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Research Workbench API listening on http://127.0.0.1:${PORT}`);
  if (fs.existsSync(webDistDir)) {
    console.log(`Research Workbench UI available at http://127.0.0.1:${PORT}`);
  }
});
