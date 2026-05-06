import "dotenv/config";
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

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Research Command Center API listening on http://127.0.0.1:${PORT}`);
});
