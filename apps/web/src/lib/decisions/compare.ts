/**
 * Predicted vs actual for a recorded decision. Pure and client-safe: no engine run, no I/O.
 *
 * The engine's p10–p90 band is an 80% range: even a perfect model puts about one week in five
 * outside it. So "outside" is a prompt to look at an assumption, not proof the model was wrong,
 * and the screens say so.
 */
import type { AssumptionRecord, InputSource, Range } from "@platform/engines";
import type { ActualMetric, Band, Decision, Outcome } from "./types";

export type Position = "below" | "inside" | "above";

export interface MetricCheck {
  metric: ActualMetric;
  actual: number;
  /** What the run said with the change (p10 / p50 / p90). */
  predicted: Band;
  /** The band actually used for inside/outside: the predicted one, or ±5% around a number the model treats as exact. */
  band: Band;
  /** The model had no spread for this number (e.g. staff cost from a fixed rota), so ±5% is allowed. */
  exact: boolean;
  /** What the run said with no change: used to tell whether the change itself did what it should. */
  today: Band;
  position: Position;
  /** actual − predicted p50. */
  gap: number;
  /** gap as a share of predicted p50 (0 when p50 is 0). */
  gapShare: number;
  /** Actual sits nearer the no-change number than the with-change number, and the two differ. */
  closerToToday: boolean;
}

export type ExplanationCode =
  | "demand" // fewer / more customers came than assumed
  | "capacity" // one person served fewer / more customers per hour than assumed
  | "recapture" // fewer / more customers came back at another time after hours were cut
  | "newHours" // a newly opened hour brought fewer / more customers than assumed
  | "ticket" // customers spent less / more each than assumed
  | "priceReaction" // after a price change, customers reacted more / less than assumed
  | "wage" // a staff hour cost less / more than assumed
  | "schedule" // staff hours worked differ from the plan: the change was not run as simulated
  | "needCustomers" // revenue is off; entering customers would tell demand from spend
  | "needStaffHours"; // labour is off; entering staff hours would tell schedule from wage

export interface Explanation {
  code: ExplanationCode;
  /** Reality compared with the assumption. */
  direction: "lower" | "higher";
  /** Engine assumption key, when the explanation is about one. */
  assumption?: string;
  source?: InputSource;
  /** Numbers for the sentence, already per week where it applies. */
  values: Record<string, number>;
}

export interface Comparison {
  checks: MetricCheck[];
  inside: number;
  /** Explanations, most likely first. */
  explanations: Explanation[];
}

/** How far a derived number may stray from an assumption's range before we point at it. */
const TOLERANCE = 0.05;
/** Staff hours this far from the plan mean the plan was not followed. */
const SCHEDULE_TOLERANCE = 0.07;

/** A number with (almost) no simulated spread is compared with this much slack either way. */
const EXACT_SLACK = 0.05;

/** The predicted band, widened to ±5% when the model gave a single number. */
export function effectiveBand(b: Band): { band: Band; exact: boolean } {
  const exact = b.p90 - b.p10 < Math.abs(b.p50) * 0.02;
  if (!exact) return { band: b, exact };
  const slack = Math.abs(b.p50) * EXACT_SLACK;
  return { band: { p10: b.p50 - slack, p50: b.p50, p90: b.p50 + slack }, exact };
}

const asRange = (v: number | Range): Range => (typeof v === "number" ? { low: v, mode: v, high: v } : v);

function position(actual: number, b: Band): Position {
  return actual < b.p10 ? "below" : actual > b.p90 ? "above" : "inside";
}

function versus(value: number, r: Range): "lower" | "higher" | null {
  if (value < r.low * (1 - TOLERANCE)) return "lower";
  if (value > r.high * (1 + TOLERANCE)) return "higher";
  return null;
}

/** Turn what the owner typed (one week, or the whole period; with or without VAT) into per-week numbers. */
export function perWeek(
  raw: Partial<Record<ActualMetric, number>>,
  opts: { weeks: number; entered: "week" | "period"; revenueIncludesVat: boolean; vatRate: number },
): Partial<Record<ActualMetric, number>> {
  const out: Partial<Record<ActualMetric, number>> = {};
  const div = opts.entered === "period" ? Math.max(opts.weeks, 1 / 7) : 1;
  for (const [k, v] of Object.entries(raw) as Array<[ActualMetric, number | undefined]>) {
    if (v === undefined || !Number.isFinite(v)) continue;
    let w = v / div;
    if (k === "revenue" && opts.revenueIncludesVat) w = w / (1 + opts.vatRate);
    out[k] = Math.round(w * 100) / 100;
  }
  return out;
}

/** Whole weeks (to one decimal) between two ISO dates. */
export function weeksBetween(start: string, end: string): number {
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  return Math.max(0, Math.round((days / 7) * 10) / 10);
}

export function compareOutcome(d: Pick<Decision, "prediction" | "assumptions" | "kind" | "scenario">, outcome: Pick<Outcome, "actual">): Comparison {
  const checks: MetricCheck[] = [];
  for (const [metric, actual] of Object.entries(outcome.actual) as Array<[ActualMetric, number]>) {
    const m = d.prediction.metrics[metric];
    if (!m || actual === undefined) continue;
    const gap = actual - m.scenario.p50;
    const changed = Math.abs(m.scenario.p50 - m.baseline.p50) > Math.max(1e-9, Math.abs(m.scenario.p50) * 0.01);
    const { band, exact } = effectiveBand(m.scenario);
    checks.push({
      metric,
      actual,
      predicted: m.scenario,
      band,
      exact,
      today: m.baseline,
      position: position(actual, band),
      gap: Math.round(gap * 100) / 100,
      gapShare: m.scenario.p50 === 0 ? 0 : gap / m.scenario.p50,
      closerToToday: changed && Math.abs(actual - m.baseline.p50) < Math.abs(actual - m.scenario.p50),
    });
  }
  return { checks, inside: checks.filter((c) => c.position === "inside").length, explanations: explain(d, checks) };
}

function explain(d: Pick<Decision, "prediction" | "assumptions" | "kind" | "scenario">, checks: MetricCheck[]): Explanation[] {
  const byMetric = new Map(checks.map((c) => [c.metric, c]));
  const assumption = new Map<string, AssumptionRecord>(d.assumptions.map((a) => [a.key, a]));
  const out: Explanation[] = [];
  const add = (code: ExplanationCode, direction: "lower" | "higher", key: string | undefined, values: Record<string, number> = {}) => {
    if (out.some((e) => e.code === code)) return;
    const a = key ? assumption.get(key) : undefined;
    out.push({ code, direction, ...(key ? { assumption: key } : {}), ...(a ? { source: a.source } : {}), values });
  };
  const dir = (p: Position): "lower" | "higher" => (p === "below" ? "lower" : "higher");

  const revenue = byMetric.get("revenue");
  const customers = byMetric.get("coversServed");
  const labour = byMetric.get("labourCost");
  const hours = byMetric.get("staffHours");

  // How a change in hours moves customers: closing loses some, opening gains some.
  const pc = d.prediction.metrics.coversServed;
  const closes = d.scenario.draft.changes.some((c) => c.kind === "set_hours" && c.closed) || (pc ? pc.scenario.p50 < pc.baseline.p50 : false);
  const volume = (direction: "lower" | "higher", values: Record<string, number>) => {
    add("demand", direction, "demandLevel", values);
    if (d.kind === "staffing" && direction === "lower") add("capacity", direction, "coversPerStaffHour");
    if (d.kind === "hours") add(closes ? "recapture" : "newHours", direction, closes ? "closedHourRecapture" : "newHourDemandFactor");
    if (d.kind === "price") add("priceReaction", direction, "priceElasticity");
  };

  // Revenue = customers × spend. With customers we can tell which half moved.
  if (customers && customers.position !== "inside") volume(dir(customers.position), { actual: customers.actual, p50: customers.predicted.p50 });
  // Spend per customer only matters when revenue or customers are off: otherwise it explains no gap.
  if (revenue && customers && customers.actual > 0 && (revenue.position !== "inside" || customers.position !== "inside")) {
    const ticket = assumption.get("avgTicketNet");
    if (ticket) {
      const implied = revenue.actual / customers.actual;
      const v = versus(implied, asRange(ticket.value));
      if (v) add("ticket", v, "avgTicketNet", { implied: Math.round(implied * 100) / 100, assumed: asRange(ticket.value).mode });
    }
  }
  if (revenue && revenue.position !== "inside") {
    if (!customers) {
      volume(dir(revenue.position), {});
      add("ticket", dir(revenue.position), "avgTicketNet");
      add("needCustomers", dir(revenue.position), undefined);
    } else if (!out.some((e) => e.code === "ticket" || e.code === "demand")) {
      // Each half stayed inside its own range but together they fell outside: point at both.
      volume(dir(revenue.position), {});
      add("ticket", dir(revenue.position), "avgTicketNet");
    }
  }

  // Labour = staff hours × cost per hour.
  if (hours) {
    const planned = hours.predicted.p50;
    if (planned > 0 && Math.abs(hours.actual - planned) / planned > SCHEDULE_TOLERANCE)
      add("schedule", hours.actual < planned ? "lower" : "higher", undefined, { actual: hours.actual, planned });
  }
  if (labour && hours && hours.actual > 0 && (labour.position !== "inside" || hours.position !== "inside")) {
    const wage = assumption.get("staffHourlyCost");
    if (wage) {
      const implied = labour.actual / hours.actual;
      const v = versus(implied, asRange(wage.value));
      if (v) add("wage", v, "staffHourlyCost", { implied: Math.round(implied * 100) / 100, assumed: asRange(wage.value).mode });
    }
  }
  if (labour && labour.position !== "inside" && !hours) {
    add("schedule", dir(labour.position), undefined, {});
    add("wage", dir(labour.position), "staffHourlyCost");
    add("needStaffHours", dir(labour.position), undefined);
  }

  // Most likely first: things we measured beat things we guess; then our own guesses ("default")
  // before the owner's numbers; then whatever moved profit most in the original run.
  const measured = (e: Explanation) => Object.keys(e.values).length > 0;
  const swing = new Map(d.prediction.drivers.map((x) => [x.key, x.swing]));
  const hint = (e: Explanation) => e.code === "needCustomers" || e.code === "needStaffHours";
  return out
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        Number(hint(a.e)) - Number(hint(b.e)) ||
        Number(measured(b.e)) - Number(measured(a.e)) ||
        Number(b.e.source === "default") - Number(a.e.source === "default") ||
        (swing.get(b.e.assumption ?? "") ?? 0) - (swing.get(a.e.assumption ?? "") ?? 0) ||
        a.i - b.i,
    )
    .map((x) => x.e);
}

/** Days from `from` to `to` (ISO dates). Negative when `to` is earlier. */
export function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
