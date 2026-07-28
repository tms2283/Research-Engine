import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import type { Request } from "express";
import { API_ALLOWED_HOSTS, API_ALLOWED_ORIGINS, FILES_DIR } from "./config";
import { apiRouter } from "./routes";

export function requestHostname(req: Request): string | null {
  const rawHost = req.get("host")?.trim();
  if (!rawHost) return null;
  try {
    return new URL(`http://${rawHost}`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

export function isTrustedRequestHost(req: Request): boolean {
  const hostname = requestHostname(req);
  return hostname !== null && API_ALLOWED_HOSTS.has(hostname);
}

export function isTrustedBrowserOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return API_ALLOWED_ORIGINS.has(origin);
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (!isTrustedRequestHost(req)) {
      res.status(403).json({
        code: "untrusted_host",
        message: "The Research Workbench API only accepts trusted loopback hosts."
      });
      return;
    }
    if (!isTrustedBrowserOrigin(origin)) {
      res.status(403).json({
        code: "untrusted_origin",
        message: "This browser origin is not allowed to access the Research Workbench API."
      });
      return;
    }
    next();
  });
  app.use(cors({
    origin(origin, callback) {
      callback(null, origin && isTrustedBrowserOrigin(origin) ? origin : false);
    },
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept", "X-Requested-With"],
    maxAge: 600
  }));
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
  
  return app;
}
