import { z } from "zod";

/**
 * Zod 4 JSON Schema export for agent tool discovery.
 */
export function zodToJsonSchema(schema: unknown): Record<string, unknown> {
  try {
    if (schema && typeof schema === "object") {
      return z.toJSONSchema(schema as z.ZodType) as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  return { type: "object", additionalProperties: true };
}
