import { describe, expect, it, vi } from "vitest";
import { resolveTheme } from "./theme";

describe("theme", () => {
  it("resolves explicit light and dark preferences", () => {
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
  });

  it("resolves system preference from matchMedia", () => {
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("dark"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));
    vi.stubGlobal("window", { matchMedia });

    expect(resolveTheme("system")).toBe("dark");
    vi.unstubAllGlobals();
  });
});
