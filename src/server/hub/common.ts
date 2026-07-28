import { nanoid } from "nanoid";
export { nanoid }; // Explicitly export for services.ts
export * from "../db/mappers";
export { clampText, countWords } from "../utils";

export type Row = Record<string, unknown>;

export type { DiscoveryProviderDiagnostic } from "../../shared/types";
export function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function textField(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function numberField(value: unknown, fallback = 0): number {
  return typeof value === "number" ? value : Number(value) || fallback;
}

export function nullableTextField(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function decodePdfPayload(payload: string) {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  if (!base64 || !/^[a-z0-9+/=\s]+$/i.test(base64)) return null;
  return Buffer.from(base64.replace(/\s+/g, ""), "base64");
}

export function decodeDocxPayload(payload: string) {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  if (!base64 || !/^[a-z0-9+/=\s]+$/i.test(base64)) return null;
  return Buffer.from(base64.replace(/\s+/g, ""), "base64");
}
