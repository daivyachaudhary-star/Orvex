/**
 * Reads a sales file exported from a till or typed in a spreadsheet.
 * Expected columns (any order, header names in English, Estonian or Russian):
 *   date, product, sold, and optionally unsold/leftover.
 * Accepts comma, semicolon or tab separators, quoted fields, and dates as
 * YYYY-MM-DD, DD.MM.YYYY or DD/MM/YYYY. Several lines for the same product and day are added up
 * (a till export often lists each sale on its own line).
 */
import { isDay } from "./day";

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export interface CsvSalesRow {
  day: string;
  name: string;
  sold: number;
  unsold: number | null;
}

export type CsvProblem =
  | { line: 0; code: "empty" | "no_header" }
  | { line: number; code: "bad_date" | "bad_number" | "no_product" };

export interface CsvResult {
  rows: CsvSalesRow[];
  problems: CsvProblem[];
  /** Lines read, header excluded. */
  lines: number;
}

const HEADERS: Record<"day" | "name" | "sold" | "unsold", string[]> = {
  day: ["date", "day", "kuupäev", "kuupaev", "päev", "paev", "дата", "день"],
  name: ["product", "item", "name", "toode", "nimetus", "artikkel", "toote nimi", "товар", "продукт", "наименование", "название"],
  sold: ["sold", "quantity", "qty", "count", "units", "müüdud", "muudud", "kogus", "продано", "количество", "кол-во"],
  unsold: ["unsold", "leftover", "left", "left over", "waste", "üle jäänud", "ule jaanud", "üle", "jääk", "jaak", "остаток", "не продано", "списано"],
};

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectSep(header: string): string {
  const counts = [";", ",", "\t"].map((s) => [s, header.split(s).length] as const);
  return counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

export function parseDay(s: string): string | null {
  const v: string = s.trim();
  if (DAY_ONLY.test(v)) return isDay(v) ? v : null;
  const m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (!m) return null;
  const d = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return isDay(d) ? d : null;
}

/** Whole, non-negative count. "12", "12,0" and "12.0" are fine; "1,5" is not. */
function parseCount(s: string): number | null {
  const v = s.replace(/\s/g, "").replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : null;
}

export function parseSalesCsv(text: string): CsvResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return { rows: [], problems: [{ line: 0, code: "empty" }], lines: 0 };
  const sep = detectSep(lines[0]!);
  const head = splitLine(lines[0]!, sep).map((h) => h.toLowerCase());
  const col = (k: keyof typeof HEADERS) => head.findIndex((h) => HEADERS[k].includes(h));
  const idx = { day: col("day"), name: col("name"), sold: col("sold"), unsold: col("unsold") };
  if (idx.day < 0 || idx.name < 0 || idx.sold < 0) return { rows: [], problems: [{ line: 0, code: "no_header" }], lines: lines.length - 1 };

  const problems: CsvProblem[] = [];
  const sums = new Map<string, CsvSalesRow>();
  lines.slice(1).forEach((l, i) => {
    const line = i + 2;
    const cells = splitLine(l, sep);
    const day = parseDay(cells[idx.day] ?? "");
    const name = (cells[idx.name] ?? "").trim();
    const sold = parseCount(cells[idx.sold] ?? "");
    const rawUnsold = idx.unsold >= 0 ? (cells[idx.unsold] ?? "") : "";
    const unsold = rawUnsold.trim() === "" ? null : parseCount(rawUnsold);
    if (!day) return problems.push({ line, code: "bad_date" });
    if (!name) return problems.push({ line, code: "no_product" });
    if (sold === null || (rawUnsold.trim() !== "" && unsold === null)) return problems.push({ line, code: "bad_number" });
    const key = `${day}|${name.toLowerCase()}`;
    const prev = sums.get(key);
    if (prev) {
      prev.sold += sold;
      prev.unsold = prev.unsold === null && unsold === null ? null : (prev.unsold ?? 0) + (unsold ?? 0);
    } else sums.set(key, { day, name, sold, unsold });
  });
  return { rows: [...sums.values()], problems, lines: lines.length - 1 };
}
