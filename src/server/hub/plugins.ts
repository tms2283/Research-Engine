import { getDb, json, nowIso, parseJson } from "../db/index";
import { PluginInstallRecord } from "../../shared/types";
import { installPluginSchema } from "../../shared/contracts";
import { id, Row, rowPluginInstall } from "./common";
import { recordActivity } from "./activity";

export function listPlugins(): PluginInstallRecord[] {
  return getDb().prepare("select * from plugin_installs order by name asc").all().map(r => rowPluginInstall(r as Row));
}

export async function installPlugin(input: unknown): Promise<{ pluginId: string }> {
  const parsed = installPluginSchema.parse(input) as any;
  const db = getDb();
  const pluginId = id("plg");
  const timestamp = nowIso();

  db.prepare(`
    insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    pluginId,
    parsed.name,
    parsed.version,
    1,
    json(parsed.permissions),
    json(parsed.capabilities),
    json(parsed.manifest || {}),
    timestamp,
    timestamp
  );

  if (parsed.projectId) {
    recordActivity(parsed.projectId, "plugin_installed", `Installed plugin "${parsed.name}" v${parsed.version}`, "plugin", pluginId, {
      name: parsed.name,
      version: parsed.version
    });
  }

  return { pluginId };
}
