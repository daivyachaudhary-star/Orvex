import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, parseTheme, SWATCH, THEMES } from "../src/lib/theme";

describe("themes", () => {
  it("an owner who had the removed mint theme gets the default", () => {
    expect(THEMES).not.toContain("mint");
    expect(parseTheme("mint")).toBe(DEFAULT_THEME);
  });
  it("keeps the remaining themes and the old light/dark cookie values", () => {
    expect(parseTheme("desert")).toBe("desert");
    expect(parseTheme("dark")).toBe("brown-dark");
    expect(Object.keys(SWATCH).sort()).toEqual([...THEMES].sort());
  });
});
