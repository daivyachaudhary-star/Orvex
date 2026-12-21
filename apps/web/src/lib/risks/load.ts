/**
 * Risk check: what moves profit most, how long the cash lasts, how each number is worked out, and how
 * close the engine comes to real past days. The engine does every calculation; this file only loads
 * the owner's facts and passes them through.
 */
import { cafeHourly } from "@platform/engines";
import type { Store, DayActual } from "../store/types";
import { cafeFactsToEngineInput, survivalFacts, CAFE_FACT_KEYS } from "../onboarding/cafe";
import { addDays, isDay } from "../sales/day";
import { explainBasis } from "../simulate/explain";
import type { ExplainedBasis } from "../simulate/run";
import type { FactInput } from "../facts";

export type RiskError = "signed_out" | "no_business" | "not_cafe" | "bad_profile";

export interface RiskSetup {
  business: { name: string; currency: string; timezone: string | null };
  input: cafeHourly.CafeInput;
  facts: FactInput[];
  survivalFacts: ReturnType<typeof survivalFacts>;
  vatRate: number;
}

export async function loadRiskSetup(store: Store): Promise<{ ok: true; setup: RiskSetup; businessId: string } | { ok: false; error: RiskError }> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  if (biz.economicModel !== "capacity_service") return { ok: false, error: "not_cafe" };
  const facts = await store.currentFacts(biz.id);
  try {
    const input = cafeFactsToEngineInput(biz, facts);
    const vat = facts.find((f) => f.key === CAFE_FACT_KEYS.vatRate)?.value;
    return {
      ok: true,
      businessId: biz.id,
      setup: {
        business: { name: biz.name, currency: biz.currency, timezone: biz.timezone },
        input,
        facts,
        survivalFacts: survivalFacts(facts),
        vatRate: typeof vat === "number" ? vat : 0,
      },
    };
  } catch {
    return { ok: false, error: "bad_profile" };
  }
}

/** Translation codes for every basis text an explanation mentions. */
export function basesOf(explain: cafeHourly.WeekExplanation): Record<string, ExplainedBasis> {
  const out: Record<string, ExplainedBasis> = {};
  for (const side of [explain.baseline, explain.scenario])
    for (const fig of Object.values(side ?? {})) for (const t of fig.terms) if (t.basis) out[t.basis] = explainBasis(t.basis);
  return out;
}

// ------------------------------------------------------------------ survival

export interface SurvivalAsk {
  /** Percent fewer customers, 0–90. */
  salesDropPct: number;
  /** Rent rise in percent of today's rent (needs the rent), or null. */
  rentRisePct: number | null;
  /** Or a rise in money per month, when the rent isn't known. */
  extraMonthly: number | null;
}

export function survivalOn(setup: RiskSetup, ask: SurvivalAsk): cafeHourly.SurvivalResult & { rentRise: number } {
  const drop = clamp(Number(ask.salesDropPct) || 0, 0, 90) / 100;
  const rent = setup.survivalFacts.rentMonthly;
  const rise =
    ask.rentRisePct != null && rent !== null
      ? (rent * clamp(Number(ask.rentRisePct) || 0, 0, 500)) / 100
      : clamp(Number(ask.extraMonthly) || 0, 0, 10_000_000);
  const r = cafeHourly.survival(setup.input, { salesDrop: drop, extraFixedMonthly: rise, cashReserves: setup.survivalFacts.cashReserves });
  return { ...r, rentRise: Math.round(rise * 100) / 100 };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// ------------------------------------------------------------------ backtest

/** How far back the backtest looks. */
export const BACKTEST_DAYS = 120;

export interface BacktestRow extends DayActual {
  /** Takings incl. VAT from the sales tracker (units sold × menu price), when every product sold that day has a price. */
  trackerRevenueGross: number | null;
}

/**
 * Past days for the backtest: the owner's own entries, plus days the sales tracker can price on its own.
 * An entered takings figure wins over the tracker's.
 */
export async function backtestRows(store: Store, businessId: string, today: string): Promise<BacktestRow[]> {
  const from = addDays(today, -BACKTEST_DAYS);
  const to = addDays(today, -1);
  const [actuals, offerings, sold] = await Promise.all([
    store.dayActuals(businessId, from, to).catch(() => [] as DayActual[]),
    store.offerings(businessId),
    store.sales(businessId, from, to),
  ]);
  const price = new Map(offerings.map((o) => [o.id, o.unitPrice]));
  const tracker = new Map<string, number | null>();
  for (const r of sold) {
    if (r.sold === 0) continue;
    const p = price.get(r.offeringId);
    const prev = tracker.has(r.day) ? tracker.get(r.day)! : 0;
    tracker.set(r.day, p == null || prev === null ? null : prev + r.sold * p);
  }
  const days = new Map<string, BacktestRow>();
  for (const a of actuals) days.set(a.day, { ...a, trackerRevenueGross: null });
  for (const [day, rev] of tracker) {
    const row = days.get(day) ?? { day, revenueGross: null, customers: null, staff: null, source: "user_provided" as const, trackerRevenueGross: null };
    row.trackerRevenueGross = rev === null ? null : Math.round(rev * 100) / 100;
    days.set(day, row);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export function backtestOn(setup: RiskSetup, rows: BacktestRow[]): cafeHourly.BacktestResult {
  const net = (g: number | null) => (g === null ? null : g / (1 + setup.vatRate));
  return cafeHourly.backtest(
    setup.input,
    rows
      .filter((r) => isDay(r.day))
      .map((r) => ({ day: r.day, revenueNet: net(r.revenueGross ?? r.trackerRevenueGross), customers: r.customers, staff: r.staff })),
  );
}

export type DayEntryResult = { ok: true } | { ok: false; error: "signed_out" | "no_business" | "invalid" | "failed" };

/** Validate and save one past day. Future days and today are refused: today isn't over yet. */
export async function saveDayActual(
  store: Store,
  raw: { day: unknown; revenueGross: unknown; customers: unknown; staff: unknown },
  today: string,
): Promise<DayEntryResult> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  const num = (v: unknown, max: number, int = false): number | null | "bad" => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > max || (int && !Number.isInteger(n))) return "bad";
    return n;
  };
  const day = raw.day;
  const revenueGross = num(raw.revenueGross, 10_000_000);
  const customers = num(raw.customers, 100_000, true);
  const staff = num(raw.staff, 200, true);
  if (!isDay(day) || day >= today || day < addDays(today, -BACKTEST_DAYS)) return { ok: false, error: "invalid" };
  if (revenueGross === "bad" || customers === "bad" || staff === "bad") return { ok: false, error: "invalid" };
  if (revenueGross === null && customers === null && staff === null) return { ok: false, error: "invalid" };
  try {
    await store.upsertDayActual(biz.id, { day, revenueGross, customers, staff });
    return { ok: true };
  } catch {
    return { ok: false, error: "failed" };
  }
}
