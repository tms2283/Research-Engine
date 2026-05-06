export type TextQualityWarning = "repaired_latin1_utf8_mojibake" | "contains_replacement_characters";

export interface TextQualityResult {
  text: string;
  warnings: TextQualityWarning[];
}

export function normalizeTextQuality(text: string): TextQualityResult {
  const repaired = repairLatin1Utf8Mojibake(text);
  const warnings: TextQualityWarning[] = [];

  if (repaired !== text) warnings.push("repaired_latin1_utf8_mojibake");
  if (repaired.includes("\uFFFD")) warnings.push("contains_replacement_characters");

  return {
    text: repaired,
    warnings
  };
}

function repairLatin1Utf8Mojibake(text: string) {
  if (!/[ÃÂ][\u0080-\u00bf\u00a0-\u00bf]|â[€œ„€™]/.test(text)) return text;
  try {
    const repaired = Buffer.from(text, "latin1").toString("utf8");
    const originalScore = mojibakeScore(text);
    const repairedScore = mojibakeScore(repaired);
    return repairedScore < originalScore ? repaired : text;
  } catch {
    return text;
  }
}

function mojibakeScore(value: string) {
  return (value.match(/[ÃÂ�]|â[€œ„€™]/g) ?? []).length;
}
