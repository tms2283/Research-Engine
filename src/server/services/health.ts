import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, FILES_DIR } from "../config";
import { CURRENT_SCHEMA_VERSION, getDb, getSchemaVersion } from "../db/index";
import { APP_NAME, APP_VERSION } from "../version";
import { providerStatus } from "../services";

export function health() {
  const db = getDb();
  const dbPath = path.join(DATA_DIR, "research-command-center.sqlite");

  return {
    ok: true,
    app: APP_NAME,
    appVersion: APP_VERSION,
    schemaVersion: getSchemaVersion(db),
    expectedSchemaVersion: CURRENT_SCHEMA_VERSION,
    dataDir: DATA_DIR,
    dbPath,
    dbWritable: isWritable(DATA_DIR),
    filesDir: FILES_DIR,
    filesWritable: isWritable(FILES_DIR),
    providers: providerStatus(),
    ingestion: {
      pdfParse: true,
      cheerio: true
    }
  };
}

function isWritable(dir: string) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const sentinel = path.join(dir, ".write-check");
    fs.writeFileSync(sentinel, "ok");
    fs.unlinkSync(sentinel);
    return true;
  } catch {
    return false;
  }
}
