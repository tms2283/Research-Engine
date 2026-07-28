import type { Surface } from "../components/Header";
import { surfaces } from "../components/Header";

const SURFACE_IDS = new Set(surfaces.map((item) => item.id));

export function parseSurfaceFromHash(hash: string): Surface | null {
  const raw = hash.replace(/^#/, "").trim().toLowerCase();
  if (!raw) return null;
  return SURFACE_IDS.has(raw as Surface) ? (raw as Surface) : null;
}

export function surfaceFromLocation(): Surface | null {
  return parseSurfaceFromHash(window.location.hash);
}
