/**
 * The sales dashboard's cards, from rows the sales page already loads. Pure and client-safe, so tests
 * and the page see the same numbers. Nothing here guesses: a day with no rows is "not recorded", never 0.
 */
import type { sales as salesEngine } from "@platform/engines";
import type { Offering, SalesRow } from "../store/types";
import { addDays } from "./day";

/** How many days the "Recent days" card lists, today included. */
export const RECENT_DAYS = 7;
/** Same-weekday history for "a usual Monday". */
const USUAL_WEEKS = 8;
/** A made-ahead item with this share left over gets a waste note. */
export const HIGH_WASTE = 0.2;

export interface BoardDay {
  day: string;
  recorded: boolean;
  units: number;
  /** From priced items only; null when nothing sold that day had a price. */
  revenue: number | null;
  /** Average units on the same weekday in the weeks before; null with fewer than 2 such days. */
  usualUnits: number | null;
  /** Units against the usual, e.g. 0.12 = 12% more. Null without a usual. */
  vsUsual: number | null;
}

export type NoteKind =
  | { kind: "vsUsual"; day: string; diff: number }
  | { kind: "highWaste"; name: string; rate: number }
  | { kind: "soldOut"; name: string; days: number }
  | { kind: "missing"; n: number }
  | { kind: "bestDay"; weekday: number };

/** One 7-day window. Revenue counts priced items only; leftovers count made-ahead items whose leftovers were counted. */
export interface WeekStats {
  recordedDays: number;
  units: number;
  revenue: number | null;
  /** Per recorded day, so a week with a missing day still compares fairly. */
  unitsPerDay: number | null;
  revenuePerDay: number | null;
  wasteRate: number | null;
}

export interface Performance {
  /** This week's units on days that have a usual, against the usual for those days. 1 = a usual week. */
  ratio: number;
  /** Recorded days this week that had a usual to compare with. */
  days: number;
}

export interface ChartDay {
  day: string;
  recorded: boolean;
  units: number;
  revenue: number | null;
  vsUsual: number | null;
}

export interface SalesBoard {
  today: string;
  /** Newest first, today at the top. */
  recent: BoardDay[];
  recordedRecent: number;
  /** Today's items by units sold, when today has rows. */
  todayItems: Array<{ name: string; sold: number; unsold: number | null }>;
  /** Short built-in observations, most useful first. At most 3. */
  notes: NoteKind[];
  week: WeekStats;
  prevWeek: WeekStats;
  /** Null until at least 3 recorded days this week have a usual (2+ same weekdays before). */
  performance: Performance | null;
  /** Recorded days this week that already have a usual to compare with (the gauge needs MIN_PERF_DAYS). */
  perfReadyDays: number;
  /** The last 14 days, oldest first, for the bar chart. */
  chart: ChartDay[];
  /** Average units over the recorded days in `chart`. */
  chartAvg: number | null;
}

/** How many days the bar chart shows. */
export const CHART_DAYS = 14;
/** Fewest recorded days in this week with a usual before the performance gauge shows. */
export const MIN_PERF_DAYS = 3;

function dayTotals(rows: SalesRow[], prices: Map<string, number | null>) {
  const m = new Map<string, { units: number; revenue: number; priced: boolean }>();
  for (const r of rows) {
    const t = m.get(r.day) ?? { units: 0, revenue: 0, priced: false };
    t.units += r.sold;
    const p = prices.get(r.offeringId);
    if (p != null) {
      t.revenue += r.sold * p;
      t.priced = true;
    }
    m.set(r.day, t);
  }
  return m;
}

export function buildBoard(menu: Offering[], rows: SalesRow[], today: string, insights: salesEngine.SalesInsights): SalesBoard {
  const prices = new Map(menu.map((o) => [o.id, o.unitPrice ?? null]));
  const names = new Map(menu.map((o) => [o.id, o.name]));
  const totals = dayTotals(rows, prices);

  const usualFor = (day: string): number | null => {
    const vals: number[] = [];
    for (let w = 1; w <= USUAL_WEEKS; w++) {
      const t = totals.get(addDays(day, -7 * w));
      if (t) vals.push(t.units);
    }
    return vals.length >= 2 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };

  const recent: BoardDay[] = Array.from({ length: RECENT_DAYS }, (_, i) => {
    const day = addDays(today, -i);
    const t = totals.get(day);
    const usualUnits = usualFor(day);
    return {
      day,
      recorded: !!t,
      units: t?.units ?? 0,
      revenue: t?.priced ? Math.round(t.revenue * 100) / 100 : null,
      usualUnits,
      vsUsual: t && usualUnits ? t.units / usualUnits - 1 : null,
    };
  });

  const todayItems = rows
    .filter((r) => r.day === today && names.has(r.offeringId))
    .sort((a, b) => b.sold - a.sold)
    .map((r) => ({ name: names.get(r.offeringId)!, sold: r.sold, unsold: r.unsold }));

  const notes: NoteKind[] = [];
  const latest = recent.find((d) => d.recorded && d.vsUsual !== null);
  if (latest) notes.push({ kind: "vsUsual", day: latest.day, diff: latest.vsUsual! });
  const wasteful = insights.products
    .filter((p) => p.wasteRate !== null && p.wasteRate >= HIGH_WASTE)
    .sort((a, b) => (b.wasteRate ?? 0) - (a.wasteRate ?? 0))[0];
  if (wasteful) notes.push({ kind: "highWaste", name: wasteful.name, rate: wasteful.wasteRate! });
  const soldOut = insights.products.filter((p) => p.soldOutDays >= 2).sort((a, b) => b.soldOutDays - a.soldOutDays)[0];
  if (soldOut) notes.push({ kind: "soldOut", name: soldOut.name, days: soldOut.soldOutDays });
  // Yesterday and before: today is still going, so an empty today is not "missing".
  const missing = recent.slice(1).filter((d) => !d.recorded).length;
  if (missing > 0 && rows.length > 0) notes.push({ kind: "missing", n: missing });
  if (insights.bestWeekday !== null) notes.push({ kind: "bestDay", weekday: insights.bestWeekday });

  const madeAhead = new Set(menu.filter((o) => o.madeAhead).map((o) => o.id));
  const weekStats = (end: string): WeekStats => {
    const from = addDays(end, -6);
    const inWeek = rows.filter((r) => r.day >= from && r.day <= end && names.has(r.offeringId));
    const days = new Set(inWeek.map((r) => r.day)).size;
    const units = inWeek.reduce((a, r) => a + r.sold, 0);
    const priced = inWeek.filter((r) => prices.get(r.offeringId) != null);
    const revenue = priced.length ? Math.round(priced.reduce((a, r) => a + r.sold * prices.get(r.offeringId)!, 0) * 100) / 100 : null;
    const counted = inWeek.filter((r) => madeAhead.has(r.offeringId) && r.unsold !== null);
    const made = counted.reduce((a, r) => a + r.sold + (r.unsold ?? 0), 0);
    return {
      recordedDays: days,
      units,
      revenue,
      unitsPerDay: days ? units / days : null,
      revenuePerDay: days && revenue !== null ? revenue / days : null,
      wasteRate: made > 0 ? counted.reduce((a, r) => a + (r.unsold ?? 0), 0) / made : null,
    };
  };

  const withUsual = recent.filter((d) => d.recorded && d.usualUnits);
  const performance =
    withUsual.length >= MIN_PERF_DAYS
      ? { ratio: withUsual.reduce((a, d) => a + d.units, 0) / withUsual.reduce((a, d) => a + d.usualUnits!, 0), days: withUsual.length }
      : null;

  const chart: ChartDay[] = Array.from({ length: CHART_DAYS }, (_, i) => {
    const day = addDays(today, i - CHART_DAYS + 1);
    const t = totals.get(day);
    const usual = usualFor(day);
    return { day, recorded: !!t, units: t?.units ?? 0, revenue: t?.priced ? Math.round(t.revenue * 100) / 100 : null, vsUsual: t && usual ? t.units / usual - 1 : null };
  });
  const rec = chart.filter((d) => d.recorded);

  return {
    today,
    recent,
    recordedRecent: recent.filter((d) => d.recorded).length,
    todayItems,
    notes: notes.slice(0, 3),
    week: weekStats(today),
    prevWeek: weekStats(addDays(today, -7)),
    performance,
    perfReadyDays: withUsual.length,
    chart,
    chartAvg: rec.length ? rec.reduce((a, d) => a + d.units, 0) / rec.length : null,
  };
}

/** The food cost share and VAT rate used to estimate an item's profit when its ingredient cost is missing. */
export interface CostBasis {
  /** Food and drink cost as a share of sales without VAT, e.g. 0.32. */
  foodCostShare: number;
  /** True when the owner gave the share; false when it is the regional default. */
  ownShare: boolean;
  vatRate: number;
}

/** A fact's value as one number: a plain number, or the likely value of a low/likely/high range. */
const one = (v: unknown): number | null =>
  typeof v === "number" ? v : v && typeof v === "object" && typeof (v as { mode?: unknown }).mode === "number" ? (v as { mode: number }).mode : null;

export function costBasis(facts: Array<{ key: string; value: unknown; source: string }>): CostBasis | null {
  const food = facts.find((f) => f.key === "food_cost_share");
  const vat = facts.find((f) => f.key === "vat_rate");
  const share = one(food?.value);
  const rate = one(vat?.value);
  if (share === null || rate === null) return null;
  return { foodCostShare: share, ownShare: food!.source === "user_provided" || food!.source === "verified", vatRate: rate };
}

export interface ItemMargin {
  /** Price without VAT minus the ingredient cost of one. */
  profit: number;
  cost: number;
  /** owner: the cost the owner typed in; estimate: price × food cost share. */
  costFrom: "owner" | "estimate";
}

/** Profit on one item. Null without a price, or without a cost and no basis to estimate it from. */
export function itemMargin(item: { unitPrice: number | null; unitCost: number | null }, basis: CostBasis | null): ItemMargin | null {
  if (item.unitPrice == null || item.unitPrice <= 0) return null;
  const vat = basis?.vatRate ?? null;
  if (vat === null) return null;
  const net = item.unitPrice / (1 + vat);
  if (item.unitCost != null) return { profit: round2(net - item.unitCost), cost: item.unitCost, costFrom: "owner" };
  const cost = net * basis!.foodCostShare;
  return { profit: round2(net - cost), cost: round2(cost), costFrom: "estimate" };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
