/**
 * The Today screen's numbers, from data the app already has. Pure: the owner's dashboard and the demo
 * café both go through here, so the demo shows exactly what a real owner would see. Client-safe.
 */
import { sales as salesEngine } from "@platform/engines";
import type { ActivityEvent, ProfitBand } from "../activity/types";
import { compareOutcome } from "../decisions/compare";
import type { Decision } from "../decisions/types";
import type { ScenarioDraft } from "../simulate/scenario";
import type { Offering, SalesRow } from "../store/types";

const addDays = salesEngine.addDays;
const weekdayOf = salesEngine.weekdayOf;

/** The sales card looks back this far for the latest recorded day. */
export const LATEST_DAY_WINDOW = 7;
/** Same-weekday history for "a usual Monday". */
const USUAL_WEEKS = 8;

export interface TodaySales {
  /** The latest day with numbers, today or up to a week back; null when there is none. */
  day: string | null;
  units: number;
  /** From priced items only; `revenueComplete` says whether every item sold had a price. */
  revenue: number | null;
  revenueComplete: boolean;
  /** Made-ahead items whose leftovers were counted. */
  unsold: number | null;
  wasteRate: number | null;
  /** Average units on the same weekday over the weeks before; null with fewer than 2 such days. */
  usualUnits: number | null;
  usualDays: number;
  top: { name: string; sold: number } | null;
  /** verified when any of the day's rows came straight from a connected till. */
  source: "user_provided" | "verified";
  hasMenu: boolean;
}

export interface TomorrowPlan {
  day: string;
  /** Days still needed before the tracker suggests amounts. */
  needDays: number;
  items: Array<{ name: string; low: number; high: number }>;
}

export interface DecisionRow {
  id: string;
  title: string;
  startsOn: string;
  checkInOn: string;
  predicted: ProfitBand | null;
}

export interface CheckedDecision extends DecisionRow {
  /** Metrics whose real number landed inside the predicted range, out of those checked. */
  inside: number;
  total: number;
  /** The owner's actual weekly revenue against the simulated likely value, when both exist. */
  revenue: { actual: number; predicted: number; low: number; high: number } | null;
  recordedAt: string | null;
}

export interface TodayDecisions {
  total: number;
  /** Decisions still waiting for their check-in (due or ahead), soonest check-in first. */
  open: DecisionRow[];
  /** Check-in date reached, no real numbers yet. Oldest first. */
  due: DecisionRow[];
  /** The next check-in still ahead. */
  next: DecisionRow | null;
  /** Predicted vs actual: decisions with a check-in, newest first. */
  checked: CheckedDecision[];
}

export interface SimRow {
  id: string;
  name: string;
  draft: ScenarioDraft;
  verdict: string;
  profit: ProfitBand | null;
  at: string;
}

export interface TodayData {
  business: { name: string; currency: string };
  today: string;
  sample: boolean;
  sales: TodaySales;
  tomorrow: TomorrowPlan;
  decisions: TodayDecisions;
  sims: SimRow[];
  activity: { events: ActivityEvent[]; available: boolean };
  /** The last TREND_DAYS days, oldest first, for the sales chart. A day with no rows is "not recorded", never 0. */
  trend: TrendDay[];
}

export const TREND_DAYS = 28;

export interface TrendDay {
  day: string;
  recorded: boolean;
  units: number;
  /** From priced items only; null when nothing sold that day had a price. */
  revenue: number | null;
}

export function buildTrend(allNames: Map<string, Offering>, rows: SalesRow[], today: string): TrendDay[] {
  return Array.from({ length: TREND_DAYS }, (_, i) => {
    const day = addDays(today, i - TREND_DAYS + 1);
    const dayRows = rows.filter((r) => r.day === day);
    const priced = dayRows.filter((r) => allNames.get(r.offeringId)?.unitPrice != null);
    return {
      day,
      recorded: dayRows.length > 0,
      units: dayRows.reduce((s, r) => s + r.sold, 0),
      revenue: priced.length ? Math.round(priced.reduce((s, r) => s + r.sold * allNames.get(r.offeringId)!.unitPrice!, 0) * 100) / 100 : null,
    };
  });
}

const band = (d: Decision): ProfitBand | null => {
  const p = d.prediction.metrics.operatingProfit?.delta;
  return p ? { p10: Math.round(p.p10), p50: Math.round(p.p50), p90: Math.round(p.p90), chanceUp: p.probabilityPositive } : null;
};
const row = (d: Decision): DecisionRow => ({ id: d.id, title: d.title, startsOn: d.startsOn, checkInOn: d.checkInOn, predicted: band(d) });

export function buildDecisions(all: Decision[], today: string): TodayDecisions {
  const open = all.filter((d) => !d.outcome && d.status !== "dropped" && d.status !== "reverted");
  const due = open.filter((d) => d.checkInOn <= today).sort((a, b) => a.checkInOn.localeCompare(b.checkInOn)).map(row);
  const ahead = open.filter((d) => d.checkInOn > today).sort((a, b) => a.checkInOn.localeCompare(b.checkInOn));
  const checked = all
    .filter((d) => d.outcome)
    .sort((a, b) => (b.outcomeRecordedAt ?? "").localeCompare(a.outcomeRecordedAt ?? ""))
    .slice(0, 3)
    .map((d): CheckedDecision => {
      const cmp = compareOutcome(d, d.outcome!);
      const rev = cmp.checks.find((c) => c.metric === "revenue");
      return {
        ...row(d),
        inside: cmp.inside,
        total: cmp.checks.length,
        revenue: rev ? { actual: rev.actual, predicted: rev.predicted.p50, low: rev.predicted.p10, high: rev.predicted.p90 } : null,
        recordedAt: d.outcomeRecordedAt,
      };
    });
  const waiting = [...due, ...ahead.map(row)].slice(0, 4);
  return { total: all.length, open: waiting, due, next: ahead[0] ? row(ahead[0]) : null, checked };
}

export function buildSales(menu: Offering[], allNames: Map<string, Offering>, rows: SalesRow[], today: string): TodaySales {
  const from = addDays(today, -(LATEST_DAY_WINDOW - 1));
  const recent = rows.filter((r) => r.day >= from && r.day <= today);
  const day = recent.reduce<string | null>((best, r) => (best === null || r.day > best ? r.day : best), null);
  const empty: TodaySales = { day: null, units: 0, revenue: null, revenueComplete: false, unsold: null, wasteRate: null, usualUnits: null, usualDays: 0, top: null, source: "user_provided", hasMenu: menu.length > 0 };
  if (!day) return empty;
  const dayRows = recent.filter((r) => r.day === day);
  const units = dayRows.reduce((s, r) => s + r.sold, 0);
  let revenue = 0;
  let priced = 0;
  let unpricedSold = 0;
  for (const r of dayRows) {
    const p = allNames.get(r.offeringId)?.unitPrice;
    if (p != null) {
      revenue += r.sold * p;
      priced++;
    } else if (r.sold > 0) unpricedSold++;
  }
  const counted = dayRows.filter((r) => r.unsold !== null && allNames.get(r.offeringId)?.madeAhead);
  const unsold = counted.length ? counted.reduce((s, r) => s + (r.unsold ?? 0), 0) : null;
  const made = counted.reduce((s, r) => s + r.sold + (r.unsold ?? 0), 0);
  const wd = weekdayOf(day);
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (r.day >= day || r.day < addDays(day, -7 * USUAL_WEEKS) || weekdayOf(r.day) !== wd) continue;
    totals.set(r.day, (totals.get(r.day) ?? 0) + r.sold);
  }
  const usualDays = totals.size;
  const usualUnits = usualDays >= 2 ? [...totals.values()].reduce((a, b) => a + b, 0) / usualDays : null;
  const topRow = [...dayRows].sort((a, b) => b.sold - a.sold)[0];
  return {
    day,
    units,
    revenue: priced ? Math.round(revenue * 100) / 100 : null,
    revenueComplete: priced > 0 && unpricedSold === 0,
    unsold,
    wasteRate: unsold !== null && made > 0 ? unsold / made : null,
    usualUnits,
    usualDays,
    top: topRow && topRow.sold > 0 ? { name: allNames.get(topRow.offeringId)?.name ?? "?", sold: topRow.sold } : null,
    source: dayRows.some((r) => r.origin === "till") ? "verified" : "user_provided",
    hasMenu: menu.length > 0,
  };
}

export function buildTomorrow(insights: salesEngine.SalesInsights): TomorrowPlan {
  const items = insights.suggestions.flatMap((s) => (s.status === "estimate" ? [{ name: s.name, low: s.low, high: s.high }] : [])).slice(0, 3);
  return { day: insights.forDay, needDays: insights.daysUntilSuggestions, items };
}

export function buildSims(events: ActivityEvent[]): SimRow[] {
  return events.flatMap((e) =>
    e.detail.kind === "simulation_run" ? [{ id: e.id, name: e.detail.name, draft: e.detail.draft, verdict: e.detail.verdict, profit: e.detail.profit, at: e.createdAt }] : [],
  ).slice(0, 4);
}
