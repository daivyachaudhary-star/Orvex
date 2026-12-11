import type { Driver, Engine, EngineResult, RunOptions, Verdict, Warning } from "../../core/engine";
import { digest } from "../../core/digest";
import { isUncertain } from "../../core/provenance";
import { createRng, sampleNormal, sampleTriangular } from "../../core/random";
import { summarize, summarizeDelta, type SimulatedDelta, type SimulatedRange } from "../../core/stats";
import {
  UNCERTAIN_KEYS,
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
} from "./model";
import { CafeInputSchema, CafeScenarioSchema, WEEKDAYS, type CafeInput, type CafeScenario } from "./schema";

export const ENGINE_ID = "cafe-hourly";
/** Bump on any change that can move a number. Stored with every result. */
export const ENGINE_VERSION = "0.1.0";
export const DEFAULT_SEED = 20261211;
export const DEFAULT_RUNS = 2000;

export interface CafeDetail {
  period: "week";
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
  { key: "coversLostToClosedHours", unit: () => "covers/week", dp: 0 },
  { key: "labourShareOfRevenue", unit: () => "share", dp: 4 },
  { key: "openHours", unit: () => "hours/week", dp: 0 },
  { key: "staffHours", unit: () => "staff-hours/week", dp: 0 },
];

const HEADLINE: keyof WeekTotals = "operatingProfit";

function mostLikelyDraw(p: ResolvedParams, plan: WeekPlan): Draw {
  const d = Object.fromEntries(UNCERTAIN_KEYS.map((k) => [k, p.ranges[k].mode])) as Record<UncertainKey, number>;
  const newHourOwn = new Map<string, number>();
  for (const [k, nh] of plan.newHours) if (nh.ownEstimate) newHourOwn.set(k, nh.ownEstimate.mode);
  return { ...d, noise: null, newHourOwn };
}

function randomDraw(rng: () => number, p: ResolvedParams, plan: WeekPlan): Draw {
  const d = Object.fromEntries(UNCERTAIN_KEYS.map((k) => [k, sampleTriangular(rng, p.ranges[k])])) as Record<UncertainKey, number>;
  const noise = WEEKDAYS.map(() => Array.from({ length: 24 }, () => sampleNormal(rng)));
  const newHourOwn = new Map<string, number>();
  for (const [k, nh] of plan.newHours) if (nh.ownEstimate) newHourOwn.set(k, sampleTriangular(rng, nh.ownEstimate));
  return { ...d, noise, newHourOwn };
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
    out.push({ key: k, label: meta.get(k) ?? k, atLow: r2(atLow), atHigh: r2(atHigh), swing: r2(swing), unit: `${cur}/week` });
  }
  return out.sort((a, b) => b.swing - a.swing);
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
  const plan = buildPlan(input, scenario, p.minStaffWhenOpen);
  const hasChanges = scenario.changes.length > 0;

  // Paired Monte Carlo: baseline and scenario see the same draws, so the delta is the effect of the change alone.
  const rng = createRng(seed);
  const series = {
    baseline: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
    scenario: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
    delta: Object.fromEntries(METRICS.map((m) => [m.key, [] as number[]])) as Record<keyof WeekTotals, number[]>,
  };
  for (let r = 0; r < runs; r++) {
    const draw = randomDraw(rng, p, plan);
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
        "This cut saves wages with no lost sales in the model, because the model only sees serving capacity. It does not see prep, cleaning, breaks, queue length or service quality. Check those with the owner before trusting the saving.",
    });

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
    verdict: verdictFor(delta[HEADLINE]!, hasChanges, (options.materialityShare ?? 0.005) * baselinePack.revenue!.p50),
    drivers: drivers(plan, p, hasChanges, cur),
    assumptionsUsed: p.assumptions,
    warnings,
    detail: {
      period: "week",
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
  const short = rows.filter((r) => r.lostToCapacity > 0.5).map((r) => ({ day: r.day, hour: r.hour }));
  if (short.length)
    out.push({
      code: "UNDERSTAFFED_HOURS",
      severity: "caution",
      message: `At most-likely values, demand exceeds staff capacity in ${short.length} baseline hour(s): ${slotList(short)}.`,
      params: { count: short.length, slots: short },
    });
  return out;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export const cafeHourlyEngine: Engine<CafeInput, CafeScenario, CafeDetail> = {
  id: ENGINE_ID,
  version: ENGINE_VERSION,
  economicModel: "capacity_service",
  description: "Hourly café economics: demand vs staffing capacity, labour and running costs, for staffing and opening-hours scenarios.",
  inputSchema: CafeInputSchema as any,
  scenarioSchema: CafeScenarioSchema as any,
  simulate: simulateCafe,
};

export * from "./schema";
export { DEFAULTS } from "./model";
export type { HourRow, WeekTotals } from "./model";
