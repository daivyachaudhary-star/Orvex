/**
 * Analyses on top of the café engine (v0.2.0 of the analyses, engine 0.5.0):
 *
 * - sensitivity():  which inputs move monthly operating profit most, one at a time, as a ranked list.
 * - explainWeek():  every key figure with its formula, the inputs it used and where each input came from.
 * - survival():     cash runway, a sales drop, a rent rise and break-even revenue.
 * - backtest():     the engine's prediction for past days the owner recorded, against what really happened.
 *
 * Pure: no I/O, no clock. Every number comes from the same model functions the simulations use,
 * so nothing here can disagree with a simulation run on the same input.
 */
import type { InputSource, Range } from "../../core/provenance";
import { toRange } from "../../core/provenance";
import { summarize, type SimulatedRange } from "../../core/stats";
import { createRng, sampleNormal, sampleTriangular } from "../../core/random";
import {
  UNCERTAIN_KEYS,
  SERVICE_KEYS,
  buildPlan,
  evaluateWeek,
  mostLikelyDraw,
  resolveParams,
  resolvePricing,
  resolveOwner,
  type Draw,
  type ResolvedParams,
  type UncertainKey,
  type WeekPlan,
  type WeekTotals,
} from "./model";
import { CafeInputSchema, CafeScenarioSchema, WEEKDAYS, type CafeInput, type CafeScenario, type Weekday } from "./schema";
import { simulateCafe, DEFAULT_SEED } from "./index";
import { DEFAULT_HORIZON_DAYS, learnFromDays } from "./learn";

export const ANALYSIS_VERSION = "0.2.0";
/** 52 weeks ÷ 12 months. Every monthly figure here is the engine's typical week × this. */
export const WEEKS_PER_MONTH = 52 / 12;

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;

interface Setup {
  input: CafeInput;
  scenario: CafeScenario;
  p: ResolvedParams;
  plan: WeekPlan;
  central: Draw;
}

function setup(rawInput: unknown, rawScenario?: unknown): Setup {
  const input = CafeInputSchema.parse(rawInput);
  const scenario = CafeScenarioSchema.parse(rawScenario ?? { name: "Today", changes: [] });
  const p = resolveParams(input);
  resolvePricing(input, scenario, p);
  resolveOwner(input, scenario, p);
  const plan = buildPlan(input, scenario, p.minStaffWhenOpen);
  return { input, scenario, p, plan, central: mostLikelyDraw(p, plan) };
}

const sourceOf = (p: ResolvedParams, key: string): InputSource | undefined => p.assumptions.find((a) => a.key === key)?.source;

/* ------------------------------------------------------------------ */
/* 1. Sensitivity: which inputs move monthly profit most.             */
/* ------------------------------------------------------------------ */

/**
 * The levers. Things the owner can see or control get the same-size push both ways (±5% or ±10%) so they
 * can be compared fairly. Customer behaviour the model only guesses (wait patience, walk-aways) is moved
 * across its own named range instead, because a ±10% push on a guess says nothing.
 */
export const SENSITIVITY_LEVERS = [
  { key: "customers", shock: 0.05, kind: "percent" },
  { key: "spendPerCustomer", shock: 0.05, kind: "percent" },
  { key: "prices", shock: 0.05, kind: "percent" },
  { key: "ingredientCost", shock: 0.1, kind: "percent" },
  { key: "wages", shock: 0.1, kind: "percent" },
  { key: "fixedCosts", shock: 0.1, kind: "percent" },
  { key: "throughput", shock: 0.1, kind: "percent" },
  { key: "runningCost", shock: 0.1, kind: "percent" },
  { key: "waitPatience", shock: 0, kind: "range" },
  { key: "slowServiceLoss", shock: 0, kind: "range" },
] as const;
export type LeverKey = (typeof SENSITIVITY_LEVERS)[number]["key"];

/** Which engine input or assumption each lever moves, for its source label. */
const LEVER_INPUT: Record<LeverKey, string> = {
  customers: "demandLevel",
  spendPerCustomer: "avgTicketNet",
  prices: "priceElasticity",
  ingredientCost: "foodCostShare",
  wages: "staffHourlyCost",
  fixedCosts: "fixedCostsWeekly",
  throughput: "coversPerStaffHour",
  runningCost: "runningCostPerOpenHour",
  waitPatience: "waitPatienceMinutes",
  slowServiceLoss: "slowServiceLoss",
};

export interface SensitivityItem {
  key: LeverKey;
  /** "percent": low/high are relative pushes (−0.05 / +0.05). "range": low/high are the assumption's own range ends. */
  shock: { kind: "percent" | "range"; low: number; high: number };
  /** The input or assumption the lever moves, and where today's value of it came from. */
  input: string;
  inputSource: InputSource;
  /** Monthly figure (profit today, or the change's effect on profit) with the lever at its low and high push. */
  atLow: number;
  atHigh: number;
  /** Difference from the base figure at each push. Negative = worse for profit. */
  changeAtLow: number;
  changeAtHigh: number;
  swing: number;
}

export interface SensitivityResult {
  version: string;
  source: "simulated";
  basis: "most_likely_assumptions";
  period: "month";
  /** "profit": operating profit of a typical month today. "change": what a scenario does to it. */
  measures: "profit" | "change";
  currency: string;
  base: number;
  /** Largest swing first. */
  items: SensitivityItem[];
  /** Levers that move nothing here, with why (e.g. queue behaviour only matters when staffing changes). */
  flat: LeverKey[];
  /** Elasticity the price lever used (most-likely value). */
  priceElasticityUsed: number;
}

export function sensitivity(rawInput: unknown, rawScenario?: unknown): SensitivityResult {
  const s = setup(rawInput, rawScenario);
  const { p, plan, central, scenario } = s;
  const compare = scenario.changes.length > 0;
  const hasPrice = scenario.changes.some((c) => c.kind === "set_price");
  const elasticity = p.pricing?.elasticity.mode ?? (s.input.assumptions.priceElasticity ? toRange(s.input.assumptions.priceElasticity.value).mode : -0.8);

  const monthly = (pp: ResolvedParams, draw: Draw) => {
    const sc = evaluateWeek(plan, "scenario", pp, draw).totals.operatingProfit;
    return (compare ? sc - evaluateWeek(plan, "baseline", pp, draw).totals.operatingProfit : sc) * WEEKS_PER_MONTH;
  };
  const base = monthly(p, central);

  const at = (lever: LeverKey, side: "low" | "high"): number | null => {
    const def = SENSITIVITY_LEVERS.find((l) => l.key === lever)!;
    const f = side === "low" ? 1 - def.shock : 1 + def.shock;
    const pp: ResolvedParams = { ...p };
    let d: Draw = { ...central };
    switch (lever) {
      case "customers":
        d = { ...d, demandLevel: central.demandLevel * f };
        break;
      case "spendPerCustomer":
        d = { ...d, avgTicketNet: central.avgTicketNet * f };
        break;
      case "ingredientCost":
        d = { ...d, foodCostShare: central.foodCostShare * f };
        break;
      case "throughput":
        d = { ...d, coversPerStaffHour: central.coversPerStaffHour * f };
        break;
      case "runningCost":
        d = { ...d, runningCostPerOpenHour: central.runningCostPerOpenHour * f };
        break;
      case "wages":
        pp.staffHourlyCost = p.staffHourlyCost * f;
        break;
      case "fixedCosts":
        pp.fixedCostsWeekly = p.fixedCostsWeekly * f;
        break;
      case "prices": {
        // Only for today's profit: on a change's effect, a menu-wide price push would be a second change mixed in.
        if (hasPrice || compare) return null;
        const change = side === "low" ? -def.shock : def.shock;
        pp.pricing = { priceChange: change, salesShare: { low: 1, mode: 1, high: 1 }, elasticity: { low: elasticity, mode: elasticity, high: elasticity } };
        d = { ...d, price: { elasticity, salesShare: 1 } };
        break;
      }
      case "waitPatience":
      case "slowServiceLoss": {
        const k: UncertainKey = lever === "waitPatience" ? "waitPatienceMinutes" : "slowServiceLoss";
        d = { ...d, [k]: p.ranges[k][side] };
        break;
      }
    }
    return monthly(pp, d);
  };

  const items: SensitivityItem[] = [];
  const flat: LeverKey[] = [];
  for (const def of SENSITIVITY_LEVERS) {
    const lo = at(def.key, "low");
    const hi = at(def.key, "high");
    if (lo === null || hi === null) continue;
    const swing = Math.abs(hi - lo);
    if (swing < 0.5) {
      flat.push(def.key);
      continue;
    }
    const inputKey = LEVER_INPUT[def.key];
    const src =
      def.key === "prices"
        ? (sourceOf(p, "priceElasticity") ?? (s.input.assumptions.priceElasticity?.source ?? "default"))
        : (sourceOf(p, inputKey) ?? "default");
    const range = def.kind === "range" ? p.ranges[inputKey as UncertainKey] : null;
    items.push({
      key: def.key,
      shock: range ? { kind: "range", low: range.low, high: range.high } : { kind: "percent", low: -def.shock, high: def.shock },
      input: inputKey,
      inputSource: src,
      atLow: r2(lo),
      atHigh: r2(hi),
      changeAtLow: r2(lo - base),
      changeAtHigh: r2(hi - base),
      swing: r2(swing),
    });
  }
  items.sort((a, b) => b.swing - a.swing);
  return {
    version: ANALYSIS_VERSION,
    source: "simulated",
    basis: "most_likely_assumptions",
    period: "month",
    measures: compare ? "change" : "profit",
    currency: s.input.business.currency,
    base: r2(base),
    items,
    flat,
    priceElasticityUsed: r4(elasticity),
  };
}

/* ------------------------------------------------------------------ */
/* 2. Explain this number.                                            */
/* ------------------------------------------------------------------ */

export const FIGURE_KEYS = ["coversServed", "revenue", "foodCost", "labourCost", "runningCost", "fixedCosts", "operatingProfit"] as const;
export type FigureKey = (typeof FIGURE_KEYS)[number];

/** Source of a value inside an explanation. "simulated" = worked out by the model from the other inputs. */
export type ExplainSource = InputSource | "simulated";

export interface ExplainTerm {
  key: string;
  value: number;
  /** "money", "count", "share", "hours", "multiplier", "perHour", "perStaffHour", "minutes" */
  kind: "money" | "count" | "share" | "hours" | "multiplier" | "money_per_hour" | "count_per_staff_hour";
  source: ExplainSource;
  basis?: string;
}

export interface ExplainedFigure {
  key: FigureKey;
  /** Weekly value at the most-likely value of every assumption, no week-to-week noise. Not the p50. */
  value: number;
  /** Formula code; apps translate it. */
  formula: FigureKey;
  terms: ExplainTerm[];
}

export interface WeekExplanation {
  version: string;
  basis: "most_likely_assumptions";
  period: "week";
  currency: string;
  baseline: Record<FigureKey, ExplainedFigure>;
  /** Only when a scenario with changes was given. */
  scenario?: Record<FigureKey, ExplainedFigure>;
}

export function explainWeek(rawInput: unknown, rawScenario?: unknown): WeekExplanation {
  const s = setup(rawInput, rawScenario);
  const { input, p, plan, central } = s;
  const src = (k: string): InputSource => sourceOf(p, k) ?? "default";
  const basis = (k: string) => p.assumptions.find((a) => a.key === k)?.basis;
  const demandSource: InputSource = input.demand.every((d) => d.source === "verified") ? "verified" : input.demand.some((d) => d.source === "default") ? "default" : "user_provided";
  const statedWeekly = plan.baseCovers.flat().reduce((a, b) => a + b, 0);

  const build = (which: "baseline" | "scenario"): Record<FigureKey, ExplainedFigure> => {
    const t: WeekTotals = evaluateWeek(plan, which, p, central).totals;
    const term = (key: string, value: number, kind: ExplainTerm["kind"], source: ExplainSource, b?: string): ExplainTerm => ({
      key, value: r2(value), kind, source, ...(b ? { basis: b } : {}),
    });
    const sim = (key: keyof WeekTotals, kind: ExplainTerm["kind"]) => term(key, t[key], kind, "simulated");
    const priceFactor = t.coversServed > 0 && central.avgTicketNet > 0 ? t.avgSpendPerCover / central.avgTicketNet : 1;
    const fig = (key: FigureKey, terms: ExplainTerm[]): ExplainedFigure => ({ key, value: r2(t[key]), formula: key, terms });
    const revenueTerms = [sim("coversServed", "count"), term("avgTicketNet", central.avgTicketNet, "money", src("avgTicketNet"), basis("avgTicketNet"))];
    if (Math.abs(priceFactor - 1) > 1e-6) revenueTerms.push(term("priceFactor", priceFactor, "multiplier", "simulated"));
    return {
      coversServed: fig("coversServed", [
        term("statedCustomers", statedWeekly, "count", demandSource, input.demand[0]?.basis),
        term("demandLevel", central.demandLevel, "multiplier", src("demandLevel"), basis("demandLevel")),
        sim("openHours", "hours"),
        sim("staffHours", "hours"),
        term("coversPerStaffHour", central.coversPerStaffHour, "count_per_staff_hour", src("coversPerStaffHour"), basis("coversPerStaffHour")),
        sim("coversLostToCapacity", "count"),
        sim("coversLostToClosedHours", "count"),
      ]),
      revenue: fig("revenue", revenueTerms),
      foodCost: fig("foodCost", [
        sim("coversServed", "count"),
        term("avgTicketNet", central.avgTicketNet, "money", src("avgTicketNet"), basis("avgTicketNet")),
        term("foodCostShare", central.foodCostShare, "share", src("foodCostShare"), basis("foodCostShare")),
      ]),
      labourCost: fig("labourCost", [
        term("staffHours", t.staffHours + (which === "scenario" ? t.ownerHoursFreed : 0), "hours", input.staffing.source, input.staffing.basis),
        term("staffHourlyCost", p.staffHourlyCost, "money_per_hour", src("staffHourlyCost"), basis("staffHourlyCost")),
      ]),
      runningCost: fig("runningCost", [
        term("openHours", t.openHours, "hours", input.openingHours.source, input.openingHours.basis),
        term("runningCostPerOpenHour", central.runningCostPerOpenHour, "money_per_hour", src("runningCostPerOpenHour"), basis("runningCostPerOpenHour")),
      ]),
      fixedCosts: fig("fixedCosts", [term("fixedCostsWeekly", p.fixedCostsWeekly, "money", src("fixedCostsWeekly"), basis("fixedCostsWeekly"))]),
      operatingProfit: fig("operatingProfit", [
        sim("revenue", "money"),
        sim("foodCost", "money"),
        sim("labourCost", "money"),
        sim("runningCost", "money"),
        term("fixedCosts", t.fixedCosts, "money", src("fixedCostsWeekly"), basis("fixedCostsWeekly")),
      ]),
    };
  };

  return {
    version: ANALYSIS_VERSION,
    basis: "most_likely_assumptions",
    period: "week",
    currency: input.business.currency,
    baseline: build("baseline"),
    ...(s.scenario.changes.length ? { scenario: build("scenario") } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* 3. Survival: runway, sales drop, rent rise, break-even.            */
/* ------------------------------------------------------------------ */

export interface SurvivalOptions {
  /** Share of customers lost, 0 to 0.9 (0.2 = 20% fewer). */
  salesDrop?: number;
  /** Extra fixed cost per month, e.g. a rent rise, in the business currency. */
  extraFixedMonthly?: number;
  /** Money the business can fall back on. null/undefined = the owner has not told us: no runway is worked out. */
  cashReserves?: number | null;
  runs?: number;
  seed?: number;
}

export interface Runway {
  /** Months until the cash is gone at the p10 / p50 / p90 monthly result. null = that result does not lose money. */
  worst: number | null;
  likely: number | null;
  best: number | null;
}

export interface SurvivalResult {
  version: string;
  source: "simulated";
  currency: string;
  salesDrop: number;
  extraFixedMonthly: number;
  /** Typical month today (no drop, no rise), excl. VAT. */
  today: { revenue: SimulatedRange; operatingProfit: SimulatedRange };
  /** Typical month with the drop and the rise. */
  stressed: { revenue: SimulatedRange; operatingProfit: SimulatedRange; probabilityLoss: number };
  /**
   * Monthly sales (excl. VAT) at which the business breaks even with today's opening hours and staff:
   * (fixed + wages + running costs) ÷ (1 − food cost share). Most-likely values. With the rise included.
   */
  breakEvenRevenueMonthly: number;
  /** How far sales can fall from today before the month makes a loss (most-likely values). Negative = losing already. */
  salesCushion: number;
  /** null when cash reserves are missing: never guessed. */
  runwayMonths: Runway | null;
  cashReserves: number | null;
}

export function survival(rawInput: unknown, opts: SurvivalOptions = {}): SurvivalResult {
  const input = CafeInputSchema.parse(rawInput);
  const drop = Math.min(0.9, Math.max(0, opts.salesDrop ?? 0));
  const extra = Math.max(0, opts.extraFixedMonthly ?? 0);
  const runs = opts.runs ?? 1000;
  const seed = opts.seed ?? DEFAULT_SEED;

  // The drop moves real traffic against the stated curve; the rise adds to fixed costs. Both stay labelled as the owner's.
  const level = input.assumptions.demandLevel ? toRange(input.assumptions.demandLevel.value) : null;
  const stressedInput: CafeInput = {
    ...input,
    fixedCostsWeekly: { ...input.fixedCostsWeekly, value: input.fixedCostsWeekly.value + (extra * 12) / 52 },
    assumptions: {
      ...input.assumptions,
      ...(drop > 0
        ? {
            demandLevel: {
              source: input.assumptions.demandLevel?.source ?? "user_provided",
              basis: `${input.assumptions.demandLevel?.basis ?? "Stated customers"}; ${Math.round(drop * 1000) / 10}% fewer customers (survival test)`,
              value: scaleRange(level ?? defaultLevel(input), 1 - drop),
            },
          }
        : {}),
    },
  };
  const monthOf = (r: SimulatedRange): SimulatedRange => ({
    ...r,
    p10: r2(r.p10 * WEEKS_PER_MONTH),
    p50: r2(r.p50 * WEEKS_PER_MONTH),
    p90: r2(r.p90 * WEEKS_PER_MONTH),
    mean: r2(r.mean * WEEKS_PER_MONTH),
    unit: r.unit.replace("/week", "/month"),
  });
  const none = { name: "Today", changes: [] };
  const today = simulateCafe(input, none, { runs, seed });
  const stressed = drop > 0 || extra > 0 ? simulateCafe(stressedInput, none, { runs, seed }) : today;

  // Probability of a losing month: share of runs below zero, from a quick re-run of the stressed week.
  const probabilityLoss = lossShare(stressedInput, runs, seed);

  // Break-even at most-likely values, with today's staff and hours (wages do not fall with sales).
  const s = setup(stressedInput);
  const t = evaluateWeek(s.plan, "baseline", s.p, s.central).totals;
  const fixedish = (t.fixedCosts + t.labourCost + t.runningCost) * WEEKS_PER_MONTH;
  const breakEven = fixedish / Math.max(1e-6, 1 - s.central.foodCostShare);
  const base = setup(input);
  const todayRevenue = evaluateWeek(base.plan, "baseline", base.p, base.central).totals.revenue * WEEKS_PER_MONTH;

  const cash = opts.cashReserves ?? null;
  const months = (profit: number) => (profit >= 0 || cash === null ? null : Math.round((Math.max(0, cash) / -profit) * 10) / 10);
  const sp = monthOf(stressed.baseline.operatingProfit!);
  return {
    version: ANALYSIS_VERSION,
    source: "simulated",
    currency: input.business.currency,
    salesDrop: drop,
    extraFixedMonthly: extra,
    today: { revenue: monthOf(today.baseline.revenue!), operatingProfit: monthOf(today.baseline.operatingProfit!) },
    stressed: { revenue: monthOf(stressed.baseline.revenue!), operatingProfit: sp, probabilityLoss },
    breakEvenRevenueMonthly: r2(breakEven),
    salesCushion: todayRevenue > 0 ? r4(1 - breakEven / todayRevenue) : -1,
    runwayMonths: cash === null ? null : { worst: months(sp.p10), likely: months(sp.p50), best: months(sp.p90) },
    cashReserves: cash,
  };
}

function scaleRange(r: Range, k: number): Range {
  return { low: r4(r.low * k), mode: r4(r.mode * k), high: r4(r.high * k) };
}

/** The engine's own demand-level default for this input (see resolveParams). */
function defaultLevel(input: CafeInput): Range {
  return toRange(resolveParams(input).ranges.demandLevel);
}

function lossShare(input: CafeInput, runs: number, seed: number): number {
  const s = setup(input);
  const draws = sampleDraws(s, Math.min(runs, 600), seed);
  const losing = draws.filter((d) => evaluateWeek(s.plan, "baseline", s.p, d).totals.operatingProfit < 0).length;
  return Math.round((losing / draws.length) * 1000) / 1000;
}

/** Random draws for analyses, the same way the engine draws them (one stream for service assumptions). */
function sampleDraws(s: Setup, n: number, seed: number): Draw[] {
  const rng = createRng(seed);
  const serviceRng = createRng((seed ^ 0x5eed5) >>> 0);
  const service = SERVICE_KEYS as readonly string[];
  const out: Draw[] = [];
  for (let i = 0; i < n; i++) {
    const d = Object.fromEntries(UNCERTAIN_KEYS.filter((k) => !service.includes(k)).map((k) => [k, sampleTriangular(rng, s.p.ranges[k])])) as Record<UncertainKey, number>;
    const noise = WEEKDAYS.map(() => Array.from({ length: 24 }, () => sampleNormal(rng)));
    for (const k of SERVICE_KEYS) d[k] = sampleTriangular(serviceRng, s.p.ranges[k]);
    out.push({ ...d, noise, newHourOwn: new Map() });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 4. Backtest: the engine's prediction for past days vs what happened. */
/* ------------------------------------------------------------------ */

export interface ActualDay {
  /** YYYY-MM-DD. */
  day: string;
  /** Sales that day, excl. VAT. */
  revenueNet?: number | null;
  /** Receipts (customers) that day. */
  customers?: number | null;
  /** People on shift through the open hours that day. Without it the profile's usual staffing is used. */
  staff?: number | null;
}

export interface BacktestDay {
  day: string;
  weekday: Weekday;
  /** False when the profile says the café is closed that weekday: nothing is predicted. */
  openInProfile: boolean;
  staffingFrom: "actual" | "profile";
  /** Learned from the owner's earlier days where there are any; the profile alone otherwise. */
  predicted: { revenue: SimulatedRange; customers: SimulatedRange } | null;
  /** What the profile alone says, which is also what every what-if starts from. */
  profileOnly: { revenue: SimulatedRange; customers: SimulatedRange } | null;
  /** Earlier recorded days each prediction learned from. */
  learnedFromDays: { revenue: number; customers: number };
  actual: { revenueNet: number | null; customers: number | null };
  /** (actual − predicted p50) ÷ predicted p50. null when either is missing. */
  revenueError: number | null;
  customersError: number | null;
  revenueInsideRange: boolean | null;
  customersInsideRange: boolean | null;
}

export interface ErrorStats {
  days: number;
  /** Mean of |actual − predicted| in the figure's own unit. */
  meanAbsError: number;
  /** Mean of |actual − predicted| ÷ predicted. */
  meanAbsPctError: number;
  /** Mean of (actual − predicted) ÷ predicted: positive = the model predicts too low. */
  bias: number;
  /** Share of days whose actual falls inside the predicted p10–p90. About 0.8 if the ranges are honest. */
  insideRange: number;
}

export interface BacktestResult {
  version: string;
  source: "simulated";
  currency: string;
  days: BacktestDay[];
  revenue: ErrorStats | null;
  customers: ErrorStats | null;
  /** The same days scored on the profile alone, without learning. */
  profileOnly: { revenue: ErrorStats | null; customers: ErrorStats | null };
  /** Each day is predicted from days at least this many days earlier. */
  horizonDays: number;
  /** Days needed before the stats mean much. */
  minDaysForVerdict: number;
  /** predicts_*: the learned prediction. profile_*: the profile itself, which the what-ifs use, is more than 10% off. */
  readout: Array<"not_enough_days" | "ranges_too_narrow" | "ranges_too_wide" | "predicts_too_high" | "predicts_too_low" | "profile_too_high" | "profile_too_low" | "looks_calibrated">;
}

const MIN_DAYS = 14;

const relativeError = (act: number | null, r: SimulatedRange | undefined) => (act === null || !r || r.p50 <= 0 ? null : r4((act - r.p50) / r.p50));
const insideRange = (act: number | null, r: SimulatedRange | undefined) => (act === null || !r ? null : act >= r.p10 && act <= r.p90);

function weekdayOfDay(day: string): Weekday {
  const d = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(d.getTime())) throw new Error(`not a YYYY-MM-DD day: ${day}`);
  return WEEKDAYS[(d.getUTCDay() + 6) % 7]!;
}

/**
 * For each recorded day: what the engine says a typical such weekday looks like (with that day's
 * staff if given), moved by what the owner's earlier days taught (see learn.ts), then how far off it was.
 * Only days at least `horizonDays` earlier are used. The prediction ignores weather, holidays and events,
 * which is exactly what the backtest is meant to show.
 */
export function backtest(rawInput: unknown, actual: ActualDay[], opts: { runs?: number; seed?: number; horizonDays?: number } = {}): BacktestResult {
  const input = CafeInputSchema.parse(rawInput);
  const runs = opts.runs ?? 400;
  const seed = opts.seed ?? DEFAULT_SEED;
  const days = [...new Map(actual.map((a) => [a.day, a])).values()].sort((a, b) => (a.day < b.day ? -1 : 1));

  // One Monte Carlo per staffing level used (the profile's own, or a recorded head count), all seven weekdays at once.
  const cache = new Map<string, Record<Weekday, { revenue: number[]; customers: number[] }>>();
  const openDays = new Set(input.openingHours.value.flatMap((b) => b.days));
  const forStaff = (staff: number | null) => {
    const k = staff === null ? "profile" : String(staff);
    if (cache.has(k)) return cache.get(k)!;
    const changes =
      staff === null
        ? []
        : input.openingHours.value.map((b) => ({ kind: "set_staff" as const, days: b.days, fromHour: b.open, toHour: b.close, staff }));
    const s = setup(input, { name: "Backtest", changes });
    const acc = Object.fromEntries(WEEKDAYS.map((d) => [d, { revenue: [] as number[], customers: [] as number[] }])) as Record<Weekday, { revenue: number[]; customers: number[] }>;
    for (const draw of sampleDraws(s, runs, seed)) {
      const rows = evaluateWeek(s.plan, "scenario", s.p, draw, true).rows;
      for (const d of WEEKDAYS) {
        const mine = rows.filter((r) => r.day === d && r.open);
        acc[d].revenue.push(mine.reduce((a, r) => a + r.revenue, 0));
        acc[d].customers.push(mine.reduce((a, r) => a + r.served, 0));
      }
    }
    cache.set(k, acc);
    return acc;
  };

  const horizonDays = opts.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const money = `${input.business.currency}/day`;
  const typical = days.map((a) => {
    const weekday = weekdayOfDay(a.day);
    const staff = a.staff != null && a.staff >= 0 ? Math.round(a.staff) : null;
    if (!openDays.has(weekday)) return { weekday, staff, profileOnly: null };
    const acc = forStaff(staff)[weekday];
    return { weekday, staff, profileOnly: { revenue: summarize(acc.revenue, money), customers: summarize(acc.customers, "customers/day", 0) } };
  });
  const learn = (pick: "revenue" | "customers") => {
    const open = days.flatMap((a, i) => {
      const t = typical[i]!.profileOnly;
      return t ? [{ day: a.day, profile: t[pick].p50, actual: (pick === "revenue" ? a.revenueNet : a.customers) ?? null }] : [];
    });
    const learned = learnFromDays(open, horizonDays);
    return new Map(open.map((o, i) => [o.day, learned[i]!]));
  };
  const learned = { revenue: learn("revenue"), customers: learn("customers") };
  const asRange = (l: { p10: number; p50: number; p90: number }, unit: string, dp: number): SimulatedRange => {
    const round = (x: number) => Math.round(x * 10 ** dp) / 10 ** dp;
    return { p10: round(l.p10), p50: round(l.p50), p90: round(l.p90), mean: round(l.p50), unit, source: "simulated" };
  };

  const out: BacktestDay[] = days.map((a, i) => {
    const { weekday, staff, profileOnly } = typical[i]!;
    const lr = learned.revenue.get(a.day);
    const lc = learned.customers.get(a.day);
    const predicted = lr && lc ? { revenue: asRange(lr, money, 2), customers: asRange(lc, "customers/day", 0) } : null;
    const revenueNet = a.revenueNet ?? null;
    const customers = a.customers ?? null;
    return {
      day: a.day,
      weekday,
      openInProfile: profileOnly !== null,
      staffingFrom: staff === null ? "profile" : "actual",
      predicted,
      profileOnly,
      learnedFromDays: { revenue: lr?.learnedFromDays ?? 0, customers: lc?.learnedFromDays ?? 0 },
      actual: { revenueNet, customers },
      revenueError: relativeError(revenueNet, predicted?.revenue),
      customersError: relativeError(customers, predicted?.customers),
      revenueInsideRange: insideRange(revenueNet, predicted?.revenue),
      customersInsideRange: insideRange(customers, predicted?.customers),
    };
  });

  const stats = (pick: "revenue" | "customers", from: "predicted" | "profileOnly"): ErrorStats | null => {
    const rows = out.flatMap((d) => {
      const act = d.actual[pick === "revenue" ? "revenueNet" : "customers"];
      const range = d[from]?.[pick];
      return act !== null && range && range.p50 > 0 ? [{ act, range }] : [];
    });
    if (!rows.length) return null;
    const avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
    return {
      days: rows.length,
      meanAbsError: r2(avg((r) => Math.abs(r.act - r.range.p50))),
      meanAbsPctError: r4(avg((r) => Math.abs(r.act - r.range.p50) / r.range.p50)),
      bias: r4(avg((r) => (r.act - r.range.p50) / r.range.p50)),
      insideRange: r4(avg((r) => (insideRange(r.act, r.range) ? 1 : 0))),
    };
  };
  const revenue = stats("revenue", "predicted");
  const customers = stats("customers", "predicted");
  const profileOnly = { revenue: stats("revenue", "profileOnly"), customers: stats("customers", "profileOnly") };
  const main = revenue ?? customers;
  const profileMain = profileOnly.revenue ?? profileOnly.customers;
  const readout: BacktestResult["readout"] = [];
  if (!main || main.days < MIN_DAYS) readout.push("not_enough_days");
  else {
    if (main.insideRange < 0.65) readout.push("ranges_too_narrow");
    if (main.insideRange > 0.95) readout.push("ranges_too_wide");
    if (main.bias < -0.1) readout.push("predicts_too_high");
    if (main.bias > 0.1) readout.push("predicts_too_low");
    if (profileMain && profileMain.bias < -0.1) readout.push("profile_too_high");
    if (profileMain && profileMain.bias > 0.1) readout.push("profile_too_low");
    if (readout.length === 0) readout.push("looks_calibrated");
  }
  return { version: ANALYSIS_VERSION, source: "simulated", currency: input.business.currency, days: out, revenue, customers, profileOnly, horizonDays, minDaysForVerdict: MIN_DAYS, readout };
}
