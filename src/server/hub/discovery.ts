import { EXCLUDED_ACADEMIC_SOURCES, OPTIONAL_ACADEMIC_DISCOVERY_SOURCES, QUALITY_SOURCE_CATALOG } from "../academicDiscovery";
import { QualitySourceCatalogEntry, QualitySourceCatalogPayload } from "../../shared/types";
import { getDb, nowIso } from "../db/index";
import { id, rowQualitySource } from "./common";
import { providerEnv } from "../config";

export function listQualitySources(): QualitySourceCatalogPayload {
  const db = getDb();
  const builtIn: QualitySourceCatalogEntry[] = QUALITY_SOURCE_CATALOG.map((source) => ({
    id: source.id,
    name: source.name,
    url: source.url,
    category: source.category,
    accessType: source.accessType as any,
    notes: source.qualityNote || "",
    queryStatus: source.queryStatus,
    queryStrategy: source.queryStrategy || "none",
    source: "built_in" as const,
    enabled: true,
    createdAt: null,
    updatedAt: null
  }));

  const userRows = db.prepare("select * from quality_sources order by name asc").all();
  const userSources = userRows.map((row) => rowQualitySource(row as any));
  const optionalSources: QualitySourceCatalogEntry[] = OPTIONAL_ACADEMIC_DISCOVERY_SOURCES.map((source) => ({
    id: source.id,
    name: source.name,
    url: source.url,
    category: source.category,
    accessType: source.accessType,
    notes: source.qualityNote || "Requires explicit configuration.",
    queryStatus: source.queryStatus,
    queryStrategy: source.queryStrategy || "none",
    source: "built_in",
    enabled: source.id === "openalex" && Boolean(providerEnv.openAlexApiKey.trim()),
    createdAt: null,
    updatedAt: null
  }));

  const excluded = EXCLUDED_ACADEMIC_SOURCES.map((s) => ({
    id: s.id,
    name: s.name,
    documentationUrl: s.documentationUrl,
    exclusionReason: s.exclusionReason
  }));

  return {
    registryVersion: 2,
    sources: [...builtIn, ...optionalSources, ...userSources],
    excludedSources: excluded
  };
}

export function addQualitySource(input: any) {
  const db = getDb();
  const sourceId = id("qsrc");
  db.prepare(`
    insert into quality_sources (id, name, url, category, access_type, notes, enabled, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sourceId,
    input.name,
    input.url,
    input.category,
    input.accessType,
    input.notes || "",
    1,
    nowIso(),
    nowIso()
  );
  return { id: sourceId };
}
