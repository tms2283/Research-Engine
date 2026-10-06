import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { listQualitySources } from "./discovery";

describe("quality source discovery registry", () => {
  it("advertises keyed OpenAlex as optional without silently enabling it", () => {
    const handle = setupTestDb();
    try {
      const openAlex = listQualitySources().sources.find((source) => source.id === "openalex");
      expect(openAlex).toMatchObject({
        source: "built_in",
        queryStatus: "active_connector"
      });
      expect(openAlex?.notes).toMatch(/keyed|api key|required/i);
    } finally {
      handle.cleanup();
    }
  });
});
