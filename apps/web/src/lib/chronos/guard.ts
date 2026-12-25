/**
 * The number guard. Every number in a CHRONOS answer must come from a tool result in the
 * conversation (or from the owner's own words). Anything else is reported, so the answer can be
 * rewritten or the number marked as unchecked. The model never gets to invent a figure quietly.
 */
import type { Lang } from "@/i18n";
import type { NumberFlag } from "./types";

export interface FoundNumber {
  value: number;
  start: number;
  end: number;
  text: string;
}

// Thousands grouping differs by language: "1,234.5" (en) vs "1 234,5" (et, ru; also with no-break spaces).
const PATTERN: Record<Lang, RegExp> = {
  en: /(?<![\p{L}\d.,])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\p{L}\d])|(?<![\p{L}\d.,])\d+(?:\.\d+)?(?![\p{L}\d])/gu,
  et: /(?<![\p{L}\d.,])\d{1,3}(?:[   ]\d{3})+(?:,\d+)?(?![\p{L}\d])|(?<![\p{L}\d.,])\d+(?:,\d+)?(?![\p{L}\d])/gu,
  ru: /(?<![\p{L}\d.,])\d{1,3}(?:[   ]\d{3})+(?:,\d+)?(?![\p{L}\d])|(?<![\p{L}\d.,])\d+(?:,\d+)?(?![\p{L}\d])/gu,
};

function parse(token: string, lang: Lang): number {
  if (lang === "en") return Number(token.replace(/,/g, ""));
  return Number(token.replace(/[   ]/g, "").replace(",", "."));
}

/** Numbers written in a text, with their positions. List markers ("1." at the start of a line) are skipped. */
export function extractNumbers(text: string, lang: Lang): FoundNumber[] {
  const out: FoundNumber[] = [];
  for (const m of text.matchAll(PATTERN[lang])) {
    const start = m.index ?? 0;
    const token = m[0];
    const before = text.slice(0, start);
    const after = text.slice(start + token.length);
    const lineStart = /(^|\n)[ \t*_>-]*$/.test(before);
    if (lineStart && /^[.)]\s/.test(after)) continue;
    const value = parse(token, lang);
    if (Number.isFinite(value)) out.push({ value, start, end: start + token.length, text: token });
  }
  return out;
}

/** Every number inside a JSON-like value (tool inputs and outputs). */
export function collectNumbers(value: unknown, into: Set<number> = new Set()): Set<number> {
  if (typeof value === "number" && Number.isFinite(value)) into.add(value);
  else if (Array.isArray(value)) for (const v of value) collectNumbers(v, into);
  else if (value && typeof value === "object") for (const v of Object.values(value)) collectNumbers(v, into);
  return into;
}

/** Always allowed: zero and one carry no claim ("0 changes", "1 hour earlier" is restated from the change itself). */
const FREE = [0, 1];

/**
 * Is `n` (as written, unsigned) a faithful rendering of one of the allowed numbers?
 * Accepts rounding (to the nearest whole number or a relative 1%), sign dropped ("costs you €300"
 * for −300), and shares written as percentages (0.81 → 81%).
 */
export function isSupported(n: number, allowed: Iterable<number>): boolean {
  const x = Math.abs(n);
  if (FREE.includes(x)) return true;
  for (const raw of allowed) {
    // Screens show whole euros, so 7.29 is written "7". From 10 up the tolerance below covers this.
    if (Math.abs(raw) >= 1 && x === Math.round(Math.abs(raw))) return true;
    for (const a of [Math.abs(raw), Math.abs(raw) * 100]) {
      if (x === a) return true;
      const tol = Math.max(a * 0.01, a >= 10 ? 0.5 : 0.005);
      if (Math.abs(x - a) <= tol) return true;
    }
  }
  return false;
}

export interface GuardResult {
  ok: boolean;
  checked: number;
  flags: NumberFlag[];
}

export function checkNumbers(text: string, lang: Lang, allowed: Iterable<number>): GuardResult {
  const list = [...allowed];
  const found = extractNumbers(text, lang);
  const flags = found.filter((f) => !isSupported(f.value, list)).map(({ start, end, text }) => ({ start, end, text }));
  return { ok: flags.length === 0, checked: found.length, flags };
}
