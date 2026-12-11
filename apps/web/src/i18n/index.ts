import { en, type Dict } from "./en";
import { et } from "./et";
import { ru } from "./ru";

export const LANGS = ["et", "en", "ru"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "lang";

const DICTS: Record<Lang, Dict> = { en, et, ru };

export function isLang(v: unknown): v is Lang {
  return typeof v === "string" && (LANGS as readonly string[]).includes(v);
}

export function getDict(lang: Lang): Dict {
  return DICTS[lang];
}

/** Pick the first supported language from an Accept-Language header. */
export function langFromHeader(header: string | null): Lang {
  for (const part of (header ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return DEFAULT_LANG;
}

/** Replace {name} placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

export const LOCALE: Record<Lang, string> = { en: "en-GB", et: "et-EE", ru: "ru-RU" };

export type { Dict };
