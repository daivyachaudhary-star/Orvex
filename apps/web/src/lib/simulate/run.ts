import { cafeHourly, type EngineResult, type InputSource } from "@platform/engines";
import type { Store } from "../store/types";
import { buildCafeFacts, cafeFactsToEngineInput, REGION_DEFAULTS } from "../onboarding/cafe";
import { explainBasis, type BasisCode } from "./explain";
import { PRICE_PERCENT, WEEKDAYS, draftProblems, draftToEngineScenario, type DayToday, type ScenarioDraft } from "./scenario";

export type CafeResult = EngineResult<cafeHourly.CafeDetail>;

/** Inputs that are not single numbers (hours, staffing, the demand curve): shown in the assumptions list too. */
export interface InputProvenance {
  key: "openingHours" | "staffing" | "demand";
  source: InputSource;
  basis?: string;
}

/** A basis text the screens can translate: its code and values, or null to show it as stored. */
export type ExplainedBasis = { code: BasisCode; values: Record<string, string | number> } | null;

export type LoadResult =
  | { ok: true; business: { name: string; currency: string; timezone: string | null }; today: DayToday[] }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "bad_profile" };

export type RunResult =
  | {
      ok: true;
      result: CafeResult;
      inputs: InputProvenance[];
      /** Translation codes for every basis text, keyed by the text itself. */
      bases: Record<string, ExplainedBasis>;
      /** How each key figure is worked out, today and with the change (most-likely values). */
      explain: cafeHourly.WeekExplanation;
    }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "bad_profile" | "invalid" | "failed" };

async function loadInput(store: Store) {
  if (!(await store.getUser())) return { ok: false as const, error: "signed_out" as const };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false as const, error: "no_business" as const };
  if (biz.economicModel !== "capacity_service") return { ok: false as const, error: "not_cafe" as const };
  try {
    const input = cafeFactsToEngineInput(biz, await store.currentFacts(biz.id));
    return { ok: true as const, biz, input };
  } catch {
    return { ok: false as const, error: "bad_profile" as const };
  }
}

/** Today's week per weekday, as the engine will see it. */
export function weekToday(input: cafeHourly.CafeInput): DayToday[] {
  return WEEKDAYS.map((day) => {
    const hours = input.openingHours.value.find((b) => b.days.includes(day));
    if (!hours) return { day, closed: true as const };
    const staff = input.staffing.value.find((b) => b.days.includes(day))?.staff ?? 0;
    return { day, closed: false as const, open: hours.open, close: hours.close, staff };
  });
}

/**
 * The sample café: every number is our starting assumption for a small Estonian café (labelled "default"
 * everywhere), not a real business. Used for the one-tap demo; nothing about it is stored.
 */
export const SAMPLE_NAME = "Sample café";
export function sampleInput(today: string): cafeHourly.CafeInput {
  const d = REGION_DEFAULTS.EE;
  return cafeFactsToEngineInput({ name: SAMPLE_NAME, currency: d.currency, timezone: d.timezone }, sampleFacts(today));
}

/** The sample café's profile: every value is a labelled default. */
export function sampleFacts(today: string) {
  return buildCafeFacts(
    {
      businessName: SAMPLE_NAME,
      region: "EE",
      city: "Tallinn",
      openingHours: null,
      customersPerDay: null,
      avgSpendGross: null,
      revenueMonthlyGross: null,
      staffOnShift: null,
      staffHourlyCost: null,
      fixedCostsMonthly: null,
      foodCostPercent: null,
      goals: [],
    },
    today,
  );
}

export function sampleSetup(today: string): Extract<LoadResult, { ok: true }> {
  const d = REGION_DEFAULTS.EE;
  return { ok: true, business: { name: SAMPLE_NAME, currency: d.currency, timezone: d.timezone }, today: weekToday(sampleInput(today)) };
}

export async function loadSimulationSetup(store: Store): Promise<LoadResult> {
  const r = await loadInput(store);
  if (!r.ok) return r;
  return { ok: true, business: { name: r.biz.name, currency: r.biz.currency, timezone: r.biz.timezone }, today: weekToday(r.input) };
}

/**
 * Run one what-if on the signed-in owner's current profile. The engine does every calculation;
 * this only loads the facts, checks the draft and passes both through.
 */
export async function runScenario(store: Store, draft: ScenarioDraft, name: string): Promise<RunResult> {
  const r = await loadInput(store);
  if (!r.ok) return r;
  return runOnInput(r.input, draft, name);
}

/** The same what-if on the sample café. */
export function runSampleScenario(draft: ScenarioDraft, name: string, today: string): RunResult {
  return runOnInput(sampleInput(today), draft, name);
}

function runOnInput(input: cafeHourly.CafeInput, draft: ScenarioDraft, name: string): RunResult {
  const r = { input };
  if (!draft || !Array.isArray(draft.changes) || draft.changes.length === 0 || draftProblems(draft).length > 0) return { ok: false, error: "invalid" };
  const scenario = cafeHourly.CafeScenarioSchema.safeParse(draftToEngineScenario(draft, String(name ?? "").slice(0, 120) || "What if"));
  if (!scenario.success) return { ok: false, error: "invalid" };
  try {
    const result = cafeHourly.simulateCafe(r.input, scenario.data);
    const demand = r.input.demand[0]!;
    const inputs: InputProvenance[] = [
      { key: "openingHours", source: r.input.openingHours.source, ...(r.input.openingHours.basis ? { basis: r.input.openingHours.basis } : {}) },
      { key: "staffing", source: r.input.staffing.source, ...(r.input.staffing.basis ? { basis: r.input.staffing.basis } : {}) },
      { key: "demand", source: demand.source, ...(demand.basis ? { basis: demand.basis } : {}) },
    ];
    const explain = cafeHourly.explainWeek(r.input, scenario.data);
    const bases: Record<string, ExplainedBasis> = {};
    const terms = [explain.baseline, explain.scenario].flatMap((side) => Object.values(side ?? {}).flatMap((fig) => fig.terms.map((x) => x.basis)));
    for (const b of [...result.assumptionsUsed.map((a) => a.basis), ...inputs.map((i) => i.basis), ...terms]) if (b) bases[b] = explainBasis(b);
    return { ok: true, result, inputs, bases, explain };
  } catch {
    return { ok: false, error: "failed" };
  }
}

// ------------------------------------------------------------------ quick what-if slider

export type SweepKind = "staff" | "close";
export interface SweepPoint {
  /** People on shift, or the closing hour. */
  value: number;
  /** Weekly operating-profit change against today: p10, most likely, p90. Zero at today's value. */
  p10: number;
  p50: number;
  p90: number;
}
export type SweepResult =
  | { ok: true; kind: SweepKind; current: number; fromHour: number; points: SweepPoint[] }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "bad_profile" | "no_weekdays" | "failed" };

/**
 * Every position of the slider, run through the engine once up front, so dragging is instant and every
 * number shown is real engine output. Staff: weekday afternoons (14:00 to closing). Close: weekday closing hour.
 */
export function sweepOnInput(input: cafeHourly.CafeInput, kind: SweepKind): SweepResult {
  const wk = weekToday(input).filter((d): d is Extract<DayToday, { closed: false }> => !d.closed && ["mon", "tue", "wed", "thu", "fri"].includes(d.day));
  if (!wk.length) return { ok: false, error: "no_weekdays" };
  const days = wk.map((d) => d.day);
  const open = Math.min(...wk.map((d) => d.open));
  const close = Math.max(...wk.map((d) => d.close));
  const staff = Math.max(...wk.map((d) => d.staff));
  const fromHour = Math.min(close - 1, Math.max(14, open + 1));
  const current = kind === "staff" ? staff : close;
  const values =
    kind === "staff"
      ? Array.from({ length: Math.max(staff + 2, 4) }, (_, i) => i + 1)
      : Array.from({ length: Math.min(24, close + 3) - (open + 3) + 1 }, (_, i) => open + 3 + i);
  try {
    const points = values.map((value): SweepPoint => {
      if (value === current) return { value, p10: 0, p50: 0, p90: 0 };
      const changes =
        kind === "staff"
          ? [{ kind: "set_staff" as const, days, fromHour, toHour: close, staff: value }]
          : [{ kind: "set_hours" as const, days, open, close: value }];
      const res = cafeHourly.simulateCafe(input, { name: "slider", changes }, { runs: 400 });
      const d = res.delta.operatingProfit!;
      return { value, p10: d.p10, p50: d.p50, p90: d.p90 };
    });
    return { ok: true, kind, current, fromHour, points };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export async function sweepScenario(store: Store, kind: SweepKind): Promise<SweepResult> {
  const r = await loadInput(store);
  if (!r.ok) return r;
  return sweepOnInput(r.input, kind);
}

// ------------------------------------------------------------------ price curve (CHRONOS chart)

/** The percents a curve is drawn at: every 5% out to ±20% (wider when a discussed price is further out), plus the discussed ones. */
export function curvePercents(discussed: number[]): number[] {
  const far = Math.max(20, ...discussed.map((p) => Math.ceil(Math.abs(p) / 5) * 5));
  const reach = Math.min(far, Math.max(Math.abs(PRICE_PERCENT.min), PRICE_PERCENT.max));
  const out = new Set<number>();
  for (let p = -reach; p <= reach; p += 5) if (p >= PRICE_PERCENT.min && p <= PRICE_PERCENT.max) out.add(p);
  for (const p of discussed) if (Number.isFinite(p) && p >= PRICE_PERCENT.min && p <= PRICE_PERCENT.max) out.add(p);
  out.add(0);
  return [...out].sort((a, b) => a - b);
}

/**
 * One chart's points: each draft run through the engine exactly like run_simulation (same input, seed and
 * number of runs), so a discussed change lands on the same numbers the answer quotes. A null draft is today.
 * Points whose draft the engine refuses are left out.
 */
export function curveOnInput(input: cafeHourly.CafeInput, row: Array<{ x: number; draft: ScenarioDraft | null }>): Array<{ x: number; p10: number; p50: number; p90: number }> {
  const out: Array<{ x: number; p10: number; p50: number; p90: number }> = [];
  for (const { x, draft } of row) {
    if (!draft) {
      out.push({ x, p10: 0, p50: 0, p90: 0 });
      continue;
    }
    const run = runOnInput(input, draft, "chart");
    if (!run.ok) continue;
    const d = run.result.delta.operatingProfit!;
    out.push({ x, p10: d.p10, p50: d.p50, p90: d.p90 });
  }
  return out;
}

/** Load the owner's profile, let `build` lay out the row from today's week, run it. */
export async function chartCurve(
  store: Store,
  build: (week: DayToday[]) => Array<{ x: number; draft: ScenarioDraft | null }> | null,
): Promise<{ ok: true; currency: string; points: Array<{ x: number; p10: number; p50: number; p90: number }> } | { ok: false }> {
  const r = await loadInput(store);
  if (!r.ok) return { ok: false };
  const row = build(weekToday(r.input));
  if (!row) return { ok: false };
  try {
    return { ok: true, currency: r.biz.currency, points: curveOnInput(r.input, row) };
  } catch {
    return { ok: false };
  }
}
