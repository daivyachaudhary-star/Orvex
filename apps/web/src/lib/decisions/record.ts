/**
 * Server-side steps of the decision log. The prediction is never taken from the browser: the
 * scenario is run again here (the engine is deterministic for the same inputs and seed), and
 * that result is what gets pinned.
 */
import { z } from "zod";
import type { Store } from "../store/types";
import { runScenario, type CafeResult } from "../simulate/run";
import type { ScenarioDraft } from "../simulate/scenario";
import { ACTUAL_FACT_KEY, ACTUAL_METRICS, PINNED_METRICS, type ActualMetric, type Decision, type NewDecision, type PinnedPrediction } from "./types";
import { addDays, perWeek, weeksBetween } from "./compare";
import type { FactInput, StoredFact } from "../facts";
import { logActivity, profitBand } from "../activity/log";
import type { ActivityActor } from "../activity/types";
import { compareOutcome } from "./compare";

export const CHECK_IN_DAYS = [14, 30, 60, 90] as const;
export const DEFAULT_CHECK_IN_DAYS = 30;

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)));

/** Today's date where the business is (falls back to UTC). */
export function todayIn(timezone: string | null | undefined, now = new Date()): string {
  try {
    if (timezone) return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    /* unknown zone: use UTC */
  }
  return now.toISOString().slice(0, 10);
}

export const RecordDecisionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  note: z.string().trim().max(1000).optional().default(""),
  startsOn: IsoDate,
  checkInDays: z.number().int().min(7).max(365),
});
export type RecordDecisionForm = z.input<typeof RecordDecisionSchema>;

export type RecordResult = { ok: true; id: string } | { ok: false; error: "signed_out" | "no_business" | "invalid" | "run_failed" };

export async function recordDecision(store: Store, draft: ScenarioDraft, scenarioName: string, form: RecordDecisionForm, today: string, actor: ActivityActor = "owner"): Promise<RecordResult> {
  const parsed = RecordDecisionSchema.safeParse(form);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const f = parsed.data;
  // A decision can start up to a year back (logging something already done) or a year ahead.
  if (f.startsOn < addDays(today, -365) || f.startsOn > addDays(today, 365)) return { ok: false, error: "invalid" };

  const run = await runScenario(store, draft, scenarioName);
  if (!run.ok) return { ok: false, error: run.error === "signed_out" || run.error === "no_business" ? run.error : run.error === "invalid" ? "invalid" : "run_failed" };
  const biz = await store.getMyBusiness();
  if (!biz) return { ok: false, error: "no_business" };
  const facts = await store.currentFacts(biz.id);
  const d = pinDecision(run.result, draft, f, today, facts);
  const created = await store.createDecision(biz.id, d);
  await logActivity(store, biz.id, { actor, source: "simulated", detail: { kind: "decision_recorded", decisionId: created.id, title: d.title, checkInOn: d.checkInOn, profit: profitBand(run.result) } });
  return { ok: true, id: created.id };
}

/**
 * The decision as the log stores it: the run's result pinned, with the engine version, seed and the
 * fact versions it used. Also builds the demo café's sample history from real engine runs.
 */
export function pinDecision(
  r: CafeResult,
  draft: ScenarioDraft,
  f: { title: string; note: string; startsOn: string; checkInDays: number },
  today: string,
  facts: Array<Pick<StoredFact, "key" | "version" | "id">>,
): NewDecision {
  const metrics: PinnedPrediction["metrics"] = {};
  for (const k of PINNED_METRICS) {
    const b = r.baseline[k];
    const s = r.scenario[k];
    const dl = r.delta[k];
    if (!b || !s || !dl) continue;
    metrics[k] = {
      baseline: { p10: b.p10, p50: b.p50, p90: b.p90 },
      scenario: { p10: s.p10, p50: s.p50, p90: s.p90 },
      delta: { p10: dl.p10, p50: dl.p50, p90: dl.p90, probabilityPositive: dl.probabilityPositive },
    };
  }

  const d: NewDecision = {
    title: f.title,
    description: f.note || null,
    status: "decided",
    decidedOn: today,
    kind: draft.kind,
    startsOn: f.startsOn,
    checkInOn: addDays(f.startsOn, f.checkInDays),
    scenario: { draft, name: r.scenarioName },
    prediction: { metrics, verdict: r.verdict, headline: r.headlineMetric, drivers: r.drivers.slice(0, 4).map((x) => ({ key: x.key, swing: x.swing })) },
    assumptions: r.assumptionsUsed,
    engine: { id: r.engine.id, version: r.engine.version, economicModel: r.engine.economicModel, seed: r.seed, runs: r.runs, inputDigest: r.inputDigest },
    factsUsed: facts.filter((x) => !x.key.startsWith("actual.")).map((x) => ({ key: x.key, version: x.version, id: x.id })),
  };
  return d;
}

const Amount = z.number().min(0).max(100_000_000);
export const CheckInSchema = z
  .object({
    periodEnd: IsoDate,
    entered: z.enum(["week", "period"]),
    revenueIncludesVat: z.boolean(),
    actual: z.object({ revenue: Amount.optional(), labourCost: Amount.optional(), coversServed: Amount.optional(), staffHours: Amount.optional() }),
  })
  .refine((v) => Object.values(v.actual).some((x) => x !== undefined), { message: "enter at least one number", path: ["actual"] });
export type CheckInForm = z.input<typeof CheckInSchema>;

export type CheckInResult = { ok: true } | { ok: false; error: "signed_out" | "no_business" | "not_found" | "invalid" | "too_early" };

const UNIT: Record<ActualMetric, (cur: string) => string> = {
  revenue: (c) => `${c}/week excl. VAT`,
  labourCost: (c) => `${c}/week`,
  coversServed: () => "customers/week",
  staffHours: () => "staff-hours/week",
};

export async function saveCheckIn(store: Store, decisionId: string, form: CheckInForm, today: string): Promise<CheckInResult> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz) return { ok: false, error: "no_business" };
  const d: Decision | null = await store.getDecision(biz.id, decisionId);
  if (!d) return { ok: false, error: "not_found" };
  const parsed = CheckInSchema.safeParse(form);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const f = parsed.data;
  if (f.periodEnd > today || f.periodEnd <= d.startsOn) return { ok: false, error: "invalid" };
  const weeks = weeksBetween(d.startsOn, f.periodEnd);
  // Under a week of data says more about one odd day than about the change.
  if (weeks < 1) return { ok: false, error: "too_early" };

  const vat = (await store.currentFacts(biz.id)).find((x) => x.key === "vat_rate")?.value;
  const actual = perWeek(f.actual, { weeks, entered: f.entered, revenueIncludesVat: f.revenueIncludesVat, vatRate: typeof vat === "number" ? vat : 0 });
  const facts: FactInput[] = ACTUAL_METRICS.filter((k) => actual[k] !== undefined).map((k) => ({
    key: ACTUAL_FACT_KEY[k],
    value: actual[k],
    unit: UNIT[k](biz.currency),
    source: "user_provided",
    basis: `Average week ${d.startsOn} to ${f.periodEnd}, entered at the check-in of decision "${d.title}"`,
    asOf: f.periodEnd,
  }));
  await store.recordOutcome(biz.id, d.id, { periodStart: d.startsOn, periodEnd: f.periodEnd, weeks, actual }, facts);
  const cmp = compareOutcome(d, { actual });
  await logActivity(store, biz.id, { source: "user_provided", detail: { kind: "check_in_recorded", decisionId: d.id, title: d.title, inside: cmp.inside, total: cmp.checks.length } });
  return { ok: true };
}
