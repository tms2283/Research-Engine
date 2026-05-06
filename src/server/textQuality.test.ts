import { describe, expect, it } from "vitest";
import { normalizeTextQuality } from "./textQuality";

describe("text quality normalization", () => {
  it("repairs common UTF-8 text that was decoded as Latin-1", () => {
    const result = normalizeTextQuality("La gÃ©nÃ©ration augmentÃ©e aide l'analyse.");

    expect(result.text).toBe("La génération augmentée aide l'analyse.");
    expect(result.warnings).toEqual(["repaired_latin1_utf8_mojibake"]);
  });

  it("flags unrecoverable replacement characters without rewriting content", () => {
    const result = normalizeTextQuality("La g�n�ration augment�e doit être refetchée.");

    expect(result.text).toBe("La g�n�ration augment�e doit être refetchée.");
    expect(result.warnings).toEqual(["contains_replacement_characters"]);
  });
});
