import { fill, type Lang } from "@/i18n";
import { COMPANY } from "./company";
import { en } from "./content/en";
import { et } from "./content/et";
import { ru } from "./content/ru";
import type { Block, LegalContent, LegalDoc, LegalDocKey } from "./types";
import { COOKIES_VERSION, PRIVACY_VERSION, TERMS_VERSION } from "./versions";

const CONTENT: Record<Lang, LegalContent> = { en, et, ru };

export const DOC_VERSION: Record<LegalDocKey, string> = {
  terms: TERMS_VERSION,
  privacy: PRIVACY_VERSION,
  cookies: COOKIES_VERSION,
};

const fillBlock = (b: Block): Block => (typeof b === "string" ? fill(b, COMPANY) : { list: b.list.map((s) => fill(s, COMPANY)) });

/** A legal document in the given language, with the company details filled in. */
export function getLegalDoc(lang: Lang, key: LegalDocKey): LegalDoc {
  const d = CONTENT[lang][key];
  return {
    title: d.title,
    summary: fill(d.summary, COMPANY),
    sections: d.sections.map((s) => ({ ...s, body: s.body.map(fillBlock) })),
  };
}

export { LEGAL_DOCS, type LegalDocKey } from "./types";
export { CONTENT as LEGAL_CONTENT };
export * from "./versions";
