import { describe, expect, it } from "vitest";
import { LEGAL_CONTENT, LEGAL_DOCS, getLegalDoc } from "../src/legal";
import { COMPANY } from "../src/legal/company";
import type { Block, LegalDoc } from "../src/legal/types";
import { safeNext } from "../src/lib/legal/acceptance";
import { isPublicPath } from "../src/proxy";
import { LANGS } from "../src/i18n";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const shape = (b: Block) => (typeof b === "string" ? { p: placeholders(b) } : { list: b.list.map(placeholders) });
const outline = (d: LegalDoc) => ({ summary: placeholders(d.summary), sections: d.sections.map((s) => ({ id: s.id, body: s.body.map(shape) })) });

describe("legal texts", () => {
  for (const lang of ["et", "ru"] as const) {
    it(`${lang} has the same documents, sections, paragraphs, lists and placeholders as English`, () => {
      for (const k of LEGAL_DOCS) expect(outline(LEGAL_CONTENT[lang][k]), `${lang}/${k}`).toEqual(outline(LEGAL_CONTENT.en[k]));
    });
  }

  it("fills every placeholder with the company details", () => {
    for (const lang of LANGS)
      for (const k of LEGAL_DOCS) {
        const text = JSON.stringify(getLegalDoc(lang, k));
        expect(text, `${lang}/${k}`).not.toMatch(/\{\w+\}/);
      }
    expect(JSON.stringify(getLegalDoc("en", "terms"))).toContain(COMPANY.regCode);
  });

  it("section ids are unique within each document", () => {
    for (const k of LEGAL_DOCS) {
      const ids = LEGAL_CONTENT.en[k].sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("only redirects to same-site paths after accepting", () => {
    expect(safeNext("/profile?x=1")).toBe("/profile?x=1");
    expect(safeNext("//evil.example")).toBe("/onboarding");
    expect(safeNext("/\\evil.example")).toBe("/onboarding");
    expect(safeNext("https://evil.example")).toBe("/onboarding");
    expect(safeNext(null)).toBe("/onboarding");
  });

  it("keeps the legal pages public and everything else behind sign-in and acceptance", () => {
    for (const p of ["/", "/login", "/auth/callback", "/legal/terms", "/legal/privacy", "/legal/cookies"]) expect(isPublicPath(p), p).toBe(true);
    for (const p of ["/onboarding", "/profile", "/simulate", "/decisions/1", "/legal/accept", "/legal/termsx"]) expect(isPublicPath(p), p).toBe(false);
  });
});
