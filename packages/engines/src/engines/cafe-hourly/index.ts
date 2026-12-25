import type { Driver, Engine, EngineResult, RunOptions, UncertaintySplit, Verdict, Warning } from "../../core/engine";
import { digest } from "../../core/digest";
import { isUncertain, type Range } from "../../core/provenance";
import { createRng, sampleNormal, sampleTriangular } from "../../core/random";
import { summarize, summarizeDelta, type SimulatedDelta, type SimulatedRange } from "../../core/stats";
import {
  UNCERTAIN_KEYS,
  SERVICE_KEYS,
  priceFactors,
  resolvePricing,
  resolveOwner,
  buildPlan,
  evaluateWeek,
  resolveParams,
  slotList,
  type Draw,
  type HourRow,
  type ResolvedParams,
  type UncertainKey,
  type WeekPlan,
  type WeekTotals,
  mostLikelyDraw,
} from "./model";
import { CafeInputSchema, CafeScenarioSchema, WEEKDAYS, type CafeInput, type CafeScenario } from "./schema";

export const ENGINE_ID = "cafe-hourly";
/** Bump on any change that can move a number. Stored with every result. */
export const ENGINE_VERSION = "0.6.0";
export const DEFAULT_SEED = 20261211;
export const DEFAULT_RUNS = 2000;

/** What a price scenario rests on, for the screens to explain and to suggest a test. */
export interface PricingDetail {
  priceChange: number;
  /** False when the scenario changes staffing or hours too; then there is no price-only break-even. */
  priceOnly: boolean;
  /** Change in items sold of the repriced items at the low, most-likely and high elasticity. */
  itemsSoldChange: { atLow: number; atMostLikely: number; atHigh: number };
  /**
   * The elasticity at which the whole scenario breaks even on weekly profit, other assumptions at
   * their most-likely value. Null when the scenario has other changes too, or no break-even exists
   * between -10 and 0.
   */
  breakEvenElasticity: number | null;
  /** The same break-even as a change in items sold of the repriced items: what a price test should measure. */
  breakEvenItemsSoldChange: number | null;
  elasticitySource: "verified" | "user_provided" | "default";
}

/** What taking the owner off the floor trades: cash against the owner's own hours (v0.4.0). */
export interface OwnerDetail {
  /** Owner hours a week given back, at the most-likely value of everything else. */
  hoursFreed: number;
  /** "hire" = a paid person takes over, "none" = nobody does, "mixed" = both kinds of change. */
  cover: "hire" | "none" | "mixed";
  /** Weekly operating-profit change at most-likely values, no noise. Negative = the change costs cash. */
  cashChangeLikely: number;
  /**
   * The hour value at which the change breaks even: −cashChangeLikely ÷ hoursFreed. Above it, the hours back are
   * worth more to the owner than the cash they cost. 0 when the change does not cost cash. Null when no hours are freed.
   */
  breakEvenHourValue: number | null;
  hourValue: Range;
  hourValueSource: "verified" | "user_provided" | "default";
}

export interface CafeDetail {
  period: "week";
  /** Present only for scenarios with a price change. */
  pricing?: PricingDetail;
  /** Present only for scenarios that take the owner off the floor. */
  owner?: OwnerDetail;
  /** Hour-by-hour view at the most-likely value of every assumption, no random noise. Not a percentile. */
  hourlyAtMostLikely: { basis: "most_likely_assumptions"; baseline: HourRow[]; scenario: HourRow[] };
}

const METRICS: Array<{ key: keyof WeekTotals; unit: (cur: string) => string; dp?: number }> = [
  { key: "revenue", unit: (c) => `${c}/week` },
  { key: "foodCost", unit: (c) => `${c}/week` },
  { key: "labourCost", unit: (c) => `${c}/week` },
  { key: "runningCost", unit: (c) => `${c}/week` },
  { key: "fixedCosts", unit: (c) => `${c}/week` },
  { key: "contribution", unit: (c) => `${c}/week` },
  { key: "operatingProfit", unit: (c) => `${c}/week` },
  { key: "coversServed", unit: () => "covers/week", dp: 0 },
  { key: "coversLostToCapacity", unit: () => "covers/week", dp: 0 },
  { key: "coversLostToWaits", unit: () => "covers/week", dp: 0 },
  { key: "coversLostToClosedHours", unit: () => "covers/week", dp: 0 },
  { key: "labourShareOfRevenue", unit: () => "share", dp: 4 },
  { key: "avgSpendPerCover", unit: (c) => `${c}/cover` },
  { key: "openHours", unit: () => "hours/week", dp: 0 },
  { key: "staffHours", unit: () => "staff-hours/week", dp: 0 },
  { key: "ownerHoursFreed", unit: () => "hours/week", dp: 0 },
  { key: "ownerTimeValue", unit: (c) => `${c}/week` },
  { key: "profitWithOwnerTime", unit: (c) => `${c}/week` },
];

const HEADLINE: keyof WeekTotals = "operatingProfit";

function randomDraw(rng: () => number, serviceRng: () => number, ownerRng: () => number, p: ResolvedParams, plan: WeekPlan): Draw {
  const service = SERVICE_KEYS as readonly string[];
  const d = Object.fromEntries(
    UNCERTAIN_KEYS.filter((k) => !service.includes(k)).map((k) => [k, sampleTriangular(rng, p.ranges[k])]),
  ) as Record<UncertainKey, number>;
  const noise = WEEKDAYS.map(() => Array.from({ length: 24 }, () => sampleNormal(rng)));
  const newHourOwn = new Map<string, number>();
  for (const [k, nh] of plan.newHours) if (nh.ownEstimate) newHourOwn.set(k, sampleTriangular(rng, nh.ownEstimate));
  // Drawn last, so scenarios without a price change see exactly the random stream of engine 0.1.0.
  const price = p.pricing
    ? { elasticity: sampleTriangular(rng, p.pricing.elasticity), salesShare: sampleTriangular(rng, p.pricing.salesShare) }
    : undefined;
  // Service-quality draws (v0.3.0) come from their own stream, so every other draw matches v0.2.0 for the same seed.
  for (const k of SERVICE_KEYS) d[k] = sampleTriangular(serviceRng, p.ranges[k]);
  // The owner's hour value (v0.4.0) has its own stream too: other draws stay as in v0.3.0.
  const ownerHourValue = p.owner ? sampleTriangular(ownerRng, p.owner.hourValue) : undefined;
  return { ...d, noise, newHourOwn, ...(price ? { price } : {}), ...(ownerHourValue !== undefined ? { ownerHourValue } : {}) };
}

/** One-at-a-time swing: each uncertain assumption at low and high, others at most-likely, no noise. */
function drivers(plan: WeekPlan, p: ResolvedParams, compare: boolean, cur: string): Driver[] {
  const base = mostLikelyDraw(p, plan);
  const headline = (draw: Draw) => {
    const s = evaluateWeek(plan, "scenario", p, draw).totals[HEADLINE];
    return compare ? s - evaluateWeek(plan, "baseline", p, draw).totals[HEADLINE] : s;
  };
  const meta = new Map(p.assumptions.map((a) => [a.key, a.label]));
  const out: Driver[] = [];
  for (const k of UNCERTAIN_KEYS) {
    const r = p.ranges[k];
    if (!isUncertain(r)) continue;
    const atLow = headline({ ...base, [k]: r.low });
    const atHigh = headline({ ...base, [k]: r.high });
    const swing = Math.abs(atHigh - atLow);
    if (swing < 0.005) continue;
    out.push({ key: k, label: meta.get(k) ?? k, atLow: r2(atLow), atHigh: r2(atHigh), swing: r2(swing), unit: `${cur}/week`, range: r });
  }
  if (p.pricing && base.price) {
    const pr = p.pricing;
    const swings: Array<[string, Range, (v: number) => Draw]> = [
      ["priceElasticity", pr.elasticity, (v) => ({ ...base, price: { ...base.price!, elasticity: v } })],
      ["priceSalesShare", pr.salesShare, (v) => ({ ...base, price: { ...base.price!, salesShare: v } })],
    ];
    for (const [key, r, at] of swings) {
      if (!isUncertain(r)) continue;
      const atLow = headline(at(r.low));
      const atHigh = headline(at(r.high));
      const swing = Math.abs(atHigh - atLow);
      if (swing < 0.005) continue;
      out.push({ key, label: meta.get(key) ?? key, atLow: r2(atLow), atHigh: r2(atHigh), swing: r2(swing), unit: `${cur}/week`, range: r });
    }
  }
  return out.sort((a, b) => b.swing - a.swing);
}

/** Variance of a triangular distribution. */
const triVar = (r: Range) => (r.low ** 2 + r.mode ** 2 + r.high ** 2 - r.low * r.mode - r.low * r.high - r.mode * r.high) / 18;

/**
 * Adds each driver's approximate share of the headline's simulated variance, linearised around the
 * most-likely values. Shares are scaled down together if their sum passes 1 (strong interactions).
 */
export function splitUncertainty(list: Driver[], headlineSeries: number[]): { drivers: Driver[]; split: UncertaintySplit } {
  const n = headlineSeries.length;
  const mean = headlineSeries.reduce((a, b) => a + b, 0) / n;
  const total = headlineSeries.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1);
  if (!(total > 1e-9)) return { drivers: list.map((d) => ({ ...d, uncertaintyShare: 0 })), split: { otherShare: 0, method: "linear_variance_approximation" } };
  const raw = list.map((d) => {
    if (!d.range || d.range.high <= d.range.low) return 0;
    const slope = (d.atHigh - d.atLow) / (d.range.high - d.range.low);
    return (slope * slope * triVar(d.range)) / total;
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  const k = sum > 1 ? 1 / sum : 1;
  const drivers = list.map((d, i) => ({ ...d, uncertaintyShare: Math.round(raw[i]! * k * 1000) / 1000 }));
  return { drivers, split: { otherShare: Math.round(Math.max(0, 1 - sum * k) * 1000) / 1000, method: "linear_variance_approximation" } };
}

function verdictFor(d: SimulatedDelta, hasChanges: boolean, threshold: number): Verdict {
  if (!hasChanges) return "no_change";
  if (Math.max(Math.abs(d.p10), Math.abs(d.p90)) < threshold) return "negligible";
  const probPositive = d.probabilityPositive;
  if (probPositive >= 0.8) return "likely_better";
  if (probPositive <= 0.2) return "likely_worse";
  return "uncertain";
}

export function simulateCafe(rawInput: unknown, rawScenario: unknown, options: RunOptions = {}): EngineResult<CafeDetail> {
  const input: CafeInput = CafeInputSchema.parse(rawInput);
  const scenario: CafeScenario = CafeScenarioSchema.parse(rawScenario);
  const seed = options.seed ?? DEFAULT_SEED;
  const runs = options.runs ?? DEFAULT_RUNS;
  if (!Number.isInteger(runs) || runs < 100) throw new Error("runs must be an integer of at least 100");

  const cur = input.business.currency;
  const p = resolveParams(input);
  resolvePricing(input, scenario, p);
  resolveOwner(input, scenario, p);
  const plan = buildPlan(input, scenario, p.minStaffWhenOpen);
  const hasChanges = scenario.changes.length > 0;

  // Paired Monte Carlo: baseline and scenario see the same draws, so the delta is the effect of the change alone.
  const rng = createRng(seed);
  const serviceRng = createRng((seed ^ 0x5eed5) >>> 0);
  const ownerRng = createRng((seed ^ 0x0a11ce) >>> 0);
  const series = {
    baseline: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
    scenario: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
    delta: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
  };
  for (let r = 0; r < runs; r++) {
    const draw = randomDraw(rng, serviceRng, ownerRng, p, plan);
    const b = evaluateWeek(plan, "baseline", p, draw).totals;
    const s = hasChanges ? evaluateWeek(plan, "scenario", p, draw).totals : b;
    for (const m of METRICS) {
      series.baseline[m.key].push(b[m.key]);
      series.scenario[m.key].push(s[m.key]);
      series.delta[m.key].push(s[m.key] - b[m.key]);
    }
  }

  const pack = (which: "baseline" | "scenario") =>
    Object.fromEntries(METRICS.map((m) => [m.key, summarize(series[which][m.key], m.unit(cur), m.dp)])) as Record<string, SimulatedRange>;
  const delta = Object.fromEntries(METRICS.map((m) => [m.key, summarizeDelta(series.delta[m.key], m.unit(cur), m.dp)]));

  const baselinePack = pack("baseline");
  const central = mostLikelyDraw(p, plan);
  const warnings: Warning[] = [...plan.warnings, ...qualityWarnings(p, plan, central)];
  const staffDelta = delta.staffHours!.p50;
  const cutsStaff = scenario.changes.some((c) => c.kind === "set_staff");
  if (cutsStaff && staffDelta < 0 && delta.coversLostToCapacity!.p90 < 1)
    warnings.push({
      code: "STAFF_CUT_LOOKS_FREE",
      severity: "serious",
      message:
        "This cut saves wages with no lost sales in the model. The model counts serving speed and queues, but not prep, cleaning or breaks. Check those with the owner before trusting the saving.",
    });
  const serviceGuess = p.assumptions.find((a) => a.key === "slowServiceLoss")?.source === "default";
  const ownerLeavesAlone = scenario.changes.some((c) => c.kind === "owner_off" && c.cover === "none");
  if ((cutsStaff || ownerLeavesAlone) && staffDelta < 0 && serviceGuess && delta.coversLostToWaits!.p50 >= 1)
    warnings.push({
      code: "SERVICE_LOSS_ASSUMED",
      severity: "caution",
      message:
        "Fewer staff means longer waits, and the customers this loses rest on our estimate of how many walk away or come back less, taken from studies of other shops, not cafés. Watch queues and repeat customers for two weeks before trusting the saving.",
    });

  const pricing = p.pricing ? pricingDetail(plan, p, central, scenario) : undefined;
  const owner = p.owner ? ownerDetail(plan, p, central, scenario) : undefined;
  if (owner) warnings.push(...ownerWarnings(owner, scenario, cur));
  if (p.pricing) warnings.push(...pricingWarnings(p, input));

  let verdict = verdictFor(delta[HEADLINE]!, hasChanges, (options.materialityShare ?? 0.005) * baselinePack.revenue!.p50);
  // With an unmeasured elasticity whose guessed range contains the break-even, the sign of the answer
  // is decided by that guess. Say "could go either way" rather than lend the guess false confidence.
  const be = pricing?.breakEvenElasticity;
  const el = p.pricing?.elasticity;
  if (
    pricing &&
    pricing.elasticitySource === "default" &&
    be != null && el && be >= el.low && be <= el.high &&
    (verdict === "likely_better" || verdict === "likely_worse")
  ) {
    verdict = "uncertain";
    warnings.push({
      code: "PRICE_VERDICT_HELD_BACK",
      severity: "serious",
      message:
        "Whether this pays depends on how your customers react, and the break-even point sits inside our guessed range. We hold back a verdict until you have measured it.",
    });
  }

  const split = splitUncertainty(drivers(plan, p, hasChanges, cur), hasChanges ? series.delta[HEADLINE] : series.baseline[HEADLINE]);

  return {
    source: "simulated",
    engine: { id: ENGINE_ID, version: ENGINE_VERSION, economicModel: "capacity_service" },
    scenarioName: scenario.name,
    seed,
    runs,
    inputDigest: digest({ input, scenario }),
    headlineMetric: HEADLINE,
    baseline: baselinePack,
    scenario: pack("scenario"),
    delta,
    verdict,
    drivers: split.drivers,
    uncertainty: split.split,
    assumptionsUsed: p.assumptions,
    warnings,
    detail: {
      period: "week",
      ...(pricing ? { pricing } : {}),
      ...(owner ? { owner } : {}),
      hourlyAtMostLikely: {
        basis: "most_likely_assumptions",
        baseline: evaluateWeek(plan, "baseline", p, central, true).rows,
        scenario: evaluateWeek(plan, hasChanges ? "scenario" : "baseline", p, central, true).rows,
      },
    },
  };
}

function qualityWarnings(p: ResolvedParams, plan: WeekPlan, central: Draw): Warning[] {
  const out: Warning[] = [];
  const defaults = p.assumptions.filter((a) => a.source === "default").length;
  if (defaults / p.assumptions.length > 0.5)
    out.push({
      code: "DEFAULTS_DOMINATE",
      severity: "caution",
      message: `${defaults} of ${p.assumptions.length} assumptions are platform defaults, not this café's numbers. Treat the result as a rough sketch.`,
      params: { count: defaults, total: p.assumptions.length },
    });
  const rows = evaluateWeek(plan, "baseline", p, central, true).rows;
  const short = rows.filter((r) => r.demand - r.capacity > 0.5).map((r) => ({ day: r.day, hour: r.hour }));
  if (short.length)
    out.push({
      code: "UNDERSTAFFED_HOURS",
      severity: "caution",
      message: `At most-likely values, demand exceeds staff capacity in ${short.length} baseline hour(s): ${slotList(short)}.`,
      params: { count: short.length, slots: short },
    });
  return out;
}

function pricingDetail(plan: WeekPlan, p: ResolvedParams, central: Draw, scenario: CafeScenario): PricingDetail {
  const pr = p.pricing!;
  const items = (e: number) => r4(priceFactors(pr.priceChange, 1, e).itemsSold - 1);
  const elasticitySource = p.assumptions.find((a) => a.key === "priceElasticity")!.source;
  let breakEven: number | null = null;
  // Only a price-only scenario has a break-even that is about the price alone.
  const priceOnly = scenario.changes.every((c) => c.kind === "set_price");
  if (priceOnly) {
    const delta = (e: number) => {
      const d: Draw = { ...central, price: { ...central.price!, elasticity: e } };
      return evaluateWeek(plan, "scenario", p, d).totals[HEADLINE] - evaluateWeek(plan, "baseline", p, d).totals[HEADLINE];
    };
    let lo = -10;
    let hi = 0;
    const fLo = delta(lo);
    const fHi = delta(hi);
    if (fLo !== 0 && fHi !== 0 && Math.sign(fLo) !== Math.sign(fHi)) {
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (Math.sign(delta(mid)) === Math.sign(fLo)) lo = mid;
        else hi = mid;
      }
      breakEven = r4((lo + hi) / 2);
    }
  }
  return {
    priceChange: pr.priceChange,
    priceOnly,
    // Low elasticity (most negative) loses the most items on a rise.
    itemsSoldChange: { atLow: items(pr.elasticity.low), atMostLikely: items(pr.elasticity.mode), atHigh: items(pr.elasticity.high) },
    breakEvenElasticity: breakEven,
    breakEvenItemsSoldChange: breakEven === null ? null : items(breakEven),
    elasticitySource,
  };
}

function ownerDetail(plan: WeekPlan, p: ResolvedParams, central: Draw, scenario: CafeScenario): OwnerDetail {
  const s = evaluateWeek(plan, "scenario", p, central).totals;
  const b = evaluateWeek(plan, "baseline", p, central).totals;
  const cash = s.operatingProfit - b.operatingProfit;
  const hours = s.ownerHoursFreed;
  const covers = new Set(scenario.changes.flatMap((c) => (c.kind === "owner_off" ? [c.cover] : [])));
  return {
    hoursFreed: hours,
    cover: covers.size > 1 ? "mixed" : ([...covers][0] as "hire" | "none"),
    cashChangeLikely: r2(cash),
    breakEvenHourValue: hours > 0 ? r2(Math.max(0, -cash) / hours) : null,
    hourValue: p.owner!.hourValue,
    hourValueSource: p.assumptions.find((a) => a.key === "ownerHourValue")!.source,
  };
}

function ownerWarnings(o: OwnerDetail, scenario: CafeScenario, cur: string): Warning[] {
  const out: Warning[] = [];
  if (o.hoursFreed > 0 && o.breakEvenHourValue !== null && o.breakEvenHourValue > 0)
    out.push({
      code: "OWNER_TIME_TRADE",
      severity: "info",
      message: `This buys back ${o.hoursFreed} hours of your time a week. It is worth the money only if an hour of your time is worth more than ${o.breakEvenHourValue} ${cur} to you.`,
      params: { count: o.hoursFreed, value: o.breakEvenHourValue },
    });
  if (o.hourValueSource === "default")
    out.push({
      code: "OWNER_VALUE_ASSUMED",
      severity: "caution",
      message: "What an hour of your time is worth is our guess, tied to what a staff hour costs. Only you know it: set your own number.",
    });
  if (scenario.changes.some((c) => c.kind === "owner_off" && c.cover === "hire"))
    out.push({
      code: "OWNER_HIRE_NOT_COUNTED",
      severity: "caution",
      message:
        "Not counted: time to find and train the new person, a new person serving slower at first, sick days, and minimum shift lengths in a contract. The model also assumes the new person serves as fast as you do.",
    });
  return out;
}

function pricingWarnings(p: ResolvedParams, input: CafeInput): Warning[] {
  const out: Warning[] = [];
  const pr = p.pricing!;
  if (!input.assumptions.priceElasticity)
    out.push({
      code: "PRICE_REACTION_ASSUMED",
      severity: "serious",
      message:
        "This result rests on a guess about how your customers react to a price change. Nobody has measured it for your café. Test the price on a few items for two weeks before changing the whole menu.",
    });
  if (Math.abs(pr.priceChange) > 0.25)
    out.push({
      code: "PRICE_CHANGE_LARGE",
      severity: "caution",
      message: "A change this large is outside what elasticity studies measure. Customers may react much more strongly than the range used here.",
    });
  out.push({
    code: "PRICE_STEADY_STATE",
    severity: "info",
    message: "Shows a typical week after customers have adjusted. The first weeks can differ, and regulars may react slowly.",
  });
  return out;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;

export const cafeHourlyEngine: Engine<CafeInput, CafeScenario, CafeDetail> = {
  id: ENGINE_ID,
  version: ENGINE_VERSION,
  economicModel: "capacity_service",
  description: "Hourly café economics: demand vs staffing capacity, labour and running costs, for staffing, opening-hours and price scenarios.",
  inputSchema: CafeInputSchema as any,
  scenarioSchema: CafeScenarioSchema as any,
  simulate: simulateCafe,
};

export * from "./schema";
export { DEFAULTS } from "./model";
export type { HourRow, WeekTotals } from "./model";
export { priceFactors, longWaitShare } from "./model";
export * from "./analysis";
