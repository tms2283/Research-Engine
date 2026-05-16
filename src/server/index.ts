import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import { FILES_DIR, PORT, ensureDataDirs } from "./config";
import { getDb } from "./db/index";
import { apiRouter } from "./routes";

ensureDataDirs();
getDb();

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: true }));
app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: true, limit: "12mb" }));
app.use("/files", express.static(FILES_DIR));
app.use("/api", apiRouter);

const isPackaged = (process as any).pkg !== undefined;
const webDistDir = isPackaged 
  ? path.join("/", "snapshot", "research-workbench-v2", "dist", "web")
  : path.resolve(process.cwd(), "dist/web");
if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir));
  app.get(/^(?!\/api|\/files).*/, (_req, res) => {
    res.sendFile(path.join(webDistDir, "index.html"));
  });
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Research Workbench API listening on http://127.0.0.1:${PORT}`);
  if (fs.existsSync(webDistDir)) {
    console.log(`Research Workbench UI available at http://127.0.0.1:${PORT}`);
  }
});
