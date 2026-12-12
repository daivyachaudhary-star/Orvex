/**
 * Opening hours found on a map → the three day types the sign-up asks about (Mon–Fri, Saturday, Sunday).
 * Only a prefill: the owner sees and can change every value before anything is saved.
 */
import type { DayHours } from "../onboarding/cafe";

export type WeekHours = { weekday: DayHours; saturday: DayHours; sunday: DayHours };
export interface ParsedHours {
  hours: WeekHours;
  /** True when something was rounded or merged (e.g. Monday differs from Friday, or 8:30 became 8:00). */
  approximate: boolean;
}

/** Index 0 = Monday … 6 = Sunday. Each day: open intervals in minutes since midnight. */
type Week = Array<Array<[number, number]>>;

const DAY_CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function parseDaySelector(sel: string): number[] | null {
  const out = new Set<number>();
  for (const part of sel.split(",")) {
    const p = part.trim();
    const range = /^([A-Z][a-z])\s*-\s*([A-Z][a-z])$/.exec(p);
    if (range) {
      const a = DAY_CODES.indexOf(range[1]!), b = DAY_CODES.indexOf(range[2]!);
      if (a < 0 || b < 0) return null;
      for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
      continue;
    }
    const one = DAY_CODES.indexOf(p);
    if (one < 0) return null;
    out.add(one);
  }
  return [...out];
}

function parseTimes(s: string): Array<[number, number]> | null {
  const out: Array<[number, number]> = [];
  for (const part of s.split(",")) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/.exec(part.trim());
    if (!m) return null;
    const from = Number(m[1]) * 60 + Number(m[2]);
    let to = Number(m[3]) * 60 + Number(m[4]);
    if (from >= 24 * 60 || to > 24 * 60 + 59) return null;
    if (to <= from) to = 24 * 60; // past midnight: the sign-up can only say "until midnight"
    out.push([from, to]);
  }
  return out;
}

/**
 * Reads the common forms of OpenStreetMap's `opening_hours`: "Mo-Fr 08:00-18:00; Sa 09:00-15:00; Su off",
 * "24/7", several time ranges, day lists. Anything else (holidays aside) → null, so nothing is prefilled.
 */
export function parseOsmOpeningHours(raw: string | null | undefined): ParsedHours | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text || text.length > 300) return null;
  if (text === "24/7") return toWeekHours(Array.from({ length: 7 }, () => [[0, 24 * 60]]));
  const week: Week = Array.from({ length: 7 }, () => []);
  let any = false;
  for (const ruleRaw of text.split(";")) {
    const rule = ruleRaw.trim();
    if (!rule) continue;
    // Public and school holidays don't change a usual week.
    if (/^(PH|SH)\b/.test(rule)) continue;
    const m = /^((?:[A-Z][a-z]\s*(?:-\s*[A-Z][a-z])?\s*,?\s*)+)?\s*(.*)$/.exec(rule);
    if (!m) return null;
    const daySel = m[1]?.trim().replace(/,$/, "");
    let rest = (m[2] ?? "").trim();
    // "Mo-Fr,PH 08:00-…": drop the holiday part of a mixed selector.
    rest = rest.replace(/^,?\s*PH\b\s*/, "");
    const days = daySel ? parseDaySelector(daySel) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    if (/^(off|closed)$/i.test(rest)) {
      for (const d of days) week[d] = [];
      any = true;
      continue;
    }
    const times = parseTimes(rest);
    if (!times) return null;
    for (const d of days) week[d] = times; // a later rule replaces an earlier one for its days
    any = true;
  }
  return any ? toWeekHours(week) : null;
}

/** Google Places `regularOpeningHours.periods` (day 0 = Sunday). */
export interface GooglePeriod {
  open: { day: number; hour: number; minute?: number };
  close?: { day: number; hour: number; minute?: number };
}

export function parseGooglePeriods(periods: GooglePeriod[] | null | undefined): ParsedHours | null {
  if (!periods?.length) return null;
  const week: Week = Array.from({ length: 7 }, () => []);
  for (const p of periods) {
    if (!p?.open || typeof p.open.day !== "number") return null;
    const d = (p.open.day + 6) % 7; // Sunday 0 → index 6
    const from = p.open.hour * 60 + (p.open.minute ?? 0);
    if (!p.close) { // open around the clock
      for (let i = 0; i < 7; i++) week[i]!.push([0, 24 * 60]);
      continue;
    }
    let to = p.close.hour * 60 + (p.close.minute ?? 0);
    if (p.close.day !== p.open.day || to <= from) to = 24 * 60;
    week[d]!.push([from, to]);
  }
  return toWeekHours(week);
}

function dayHours(intervals: Array<[number, number]>): { h: DayHours; rounded: boolean } {
  if (intervals.length === 0) return { h: "closed", rounded: false };
  const from = Math.min(...intervals.map((i) => i[0]));
  const to = Math.max(...intervals.map((i) => i[1]));
  const open = Math.floor(from / 60);
  const close = Math.min(24, Math.ceil(to / 60));
  const rounded = from % 60 !== 0 || (to % 60 !== 0 && to < 24 * 60) || intervals.length > 1;
  return { h: close > open ? { open, close } : "closed", rounded };
}

const same = (a: DayHours, b: DayHours) => JSON.stringify(a) === JSON.stringify(b);

function toWeekHours(week: Week): ParsedHours {
  const days = week.map(dayHours);
  const workdays = days.slice(0, 5).map((d) => d.h);
  // The most common Monday–Friday pattern stands for all five.
  let weekday = workdays[0]!, best = 0;
  for (const c of workdays) {
    const n = workdays.filter((x) => same(x, c)).length;
    if (n > best) { best = n; weekday = c; }
  }
  const approximate = days.some((d) => d.rounded) || workdays.some((w) => !same(w, weekday));
  return { hours: { weekday, saturday: days[5]!.h, sunday: days[6]!.h }, approximate };
}
