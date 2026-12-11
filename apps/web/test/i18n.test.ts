import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { et } from "../src/i18n/et";
import { ru } from "../src/i18n/ru";
import { fill, langFromHeader } from "../src/i18n";

/** Every leaf path, so a missing nested key (e.g. a new industry) fails the test. */
function paths(o: unknown, prefix = ""): string[] {
  if (typeof o !== "object" || o === null) return [prefix];
  return Object.entries(o).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k));
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("translations", () => {
  for (const [name, dict] of Object.entries({ et, ru })) {
    it(`${name} has exactly the English keys and the same placeholders`, () => {
      expect(paths(dict).sort()).toEqual(paths(en).sort());
      const get = (d: any, p: string) => p.split(".").reduce((o, k) => o[k], d);
      for (const p of paths(en)) {
        const v = get(en, p);
        if (typeof v === "string") expect(placeholders(get(dict, p)), p).toEqual(placeholders(v));
      }
    });
  }

  it("fills placeholders and picks a language from the browser", () => {
    expect(fill("Step {n} of {total}", { n: 2, total: 11 })).toBe("Step 2 of 11");
    expect(langFromHeader("et-EE,et;q=0.9,en;q=0.8")).toBe("et");
    expect(langFromHeader("ru")).toBe("ru");
    expect(langFromHeader("de-DE")).toBe("en");
  });
});
