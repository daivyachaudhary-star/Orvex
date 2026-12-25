import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { buildCafeFacts, cafeFactsToEngineInput, survivalFacts, RENT_PLUS_OTHER_BASIS } from "../src/lib/onboarding/cafe";
import { updateProfileFact } from "../src/lib/profile/update";
import { backtestOn, backtestRows, loadRiskSetup, saveDayActual, survivalOn } from "../src/lib/risks/load";
import { runScenario } from "../src/lib/simulate/run";
import { en } from "../src/i18n/en";
import { et } from "../src/i18n/et";
import { ru } from "../src/i18n/ru";

const base = {
  businessName: "Kohvik Lumi",
  region: "EE" as const,
  city: "Tallinn",
  openingHours: null,
  customersPerDay: null,
  avgSpendGross: null,
  revenueMonthlyGross: null,
  staffOnShift: null,
  staffHourlyCost: null,
  fixedCostsMonthly: 3200,
  foodCostPercent: null,
  goals: [],
};
const TODAY = "2026-12-21";

async function biz() {
  return (await memoryStore.getMyBusiness())!;
}

beforeEach(() => resetMemoryStore());

describe("rent, other fixed costs and cash reserves", () => {
  it("are never given a default: skipped means missing", () => {
    const facts = buildCafeFacts({ ...base }, TODAY);
    expect(facts.map((f) => f.key)).not.toEqual(expect.arrayContaining(["rent_monthly"]));
    expect(facts.some((f) => f.key === "cash_reserves" || f.key === "other_fixed_costs_monthly")).toBe(false);
    expect(survivalFacts(facts)).toMatchObject({ rentMonthly: null, cashReserves: null, fixedFrom: "fixed", fixedMonthly: 3200 });
  });

  it("are stored as the owner's own when given at sign-up", () => {
    const facts = buildCafeFacts({ ...base, rentMonthly: 1800, cashReserves: 0 }, TODAY);
    expect(facts.find((f) => f.key === "rent_monthly")).toMatchObject({ value: 1800, source: "user_provided" });
    // Zero cash is a real answer, not a missing one.
    expect(facts.find((f) => f.key === "cash_reserves")).toMatchObject({ value: 0, source: "user_provided" });
  });

  it("rent alone keeps the fixed-costs number; rent plus other fixed costs replace it", () => {
    const facts = buildCafeFacts({ ...base, rentMonthly: 1800 }, TODAY);
    const b = { name: "K", currency: "EUR" };
    expect(cafeFactsToEngineInput(b, facts).fixedCostsWeekly.value).toBeCloseTo((3200 * 12) / 52, 6);
    const both = [...facts, { key: "other_fixed_costs_monthly", value: 900, unit: "EUR/month", source: "user_provided" as const }];
    const input = cafeFactsToEngineInput(b, both);
    expect(input.fixedCostsWeekly.value).toBeCloseTo((2700 * 12) / 52, 6);
    expect(input.fixedCostsWeekly.basis).toBe(RENT_PLUS_OTHER_BASIS);
    expect(survivalFacts(both)).toMatchObject({ fixedFrom: "rent_plus_other", fixedMonthly: 2700 });
  });

  it("can be added from the profile, 0 allowed", async () => {
    await completeCafeOnboarding(memoryStore, base, TODAY);
    expect(await updateProfileFact(memoryStore, "cash_reserves", 0, TODAY)).toEqual({ ok: true });
    expect(await updateProfileFact(memoryStore, "rent_monthly", -5, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await updateProfileFact(memoryStore, "rent_monthly", 1500, TODAY)).toEqual({ ok: true });
    const facts = await memoryStore.currentFacts((await biz()).id);
    expect(facts.find((f) => f.key === "rent_monthly")).toMatchObject({ value: 1500, source: "user_provided" });
  });
});

describe("survival check", () => {
  it("has no runway without cash, and a rent rise in % needs the rent", async () => {
    await completeCafeOnboarding(memoryStore, base, TODAY);
    const r = await loadRiskSetup(memoryStore);
    if (!r.ok) throw new Error(r.error);
    const s = survivalOn(r.setup, { salesDropPct: 70, rentRisePct: 10, extraMonthly: null });
    expect(s.runwayMonths).toBeNull();
    expect(s.rentRise).toBe(0); // no rent known: a percent rise has nothing to apply to
  });

  it("works out months of cash from the owner's own cash", async () => {
    await completeCafeOnboarding(memoryStore, { ...base, rentMonthly: 2000, cashReserves: 15000 }, TODAY);
    const r = await loadRiskSetup(memoryStore);
    if (!r.ok) throw new Error(r.error);
    const s = survivalOn(r.setup, { salesDropPct: 70, rentRisePct: 10, extraMonthly: null });
    expect(s.rentRise).toBe(200);
    expect(s.stressed.operatingProfit.p50).toBeLessThan(0);
    expect(s.runwayMonths!.likely).toBeGreaterThan(0);
  });
});

describe("backtest days", () => {
  it("saves past days only, refuses empty or bad ones", async () => {
    await completeCafeOnboarding(memoryStore, base, TODAY);
    expect(await saveDayActual(memoryStore, { day: "2026-12-14", revenueGross: "1 100,50", customers: "140", staff: "2" }, TODAY)).toEqual({ ok: true });
    expect((await saveDayActual(memoryStore, { day: TODAY, revenueGross: 100, customers: null, staff: null }, TODAY)).ok).toBe(false);
    expect((await saveDayActual(memoryStore, { day: "2026-12-15", revenueGross: "", customers: "", staff: "" }, TODAY)).ok).toBe(false);
    expect((await saveDayActual(memoryStore, { day: "2026-12-15", revenueGross: null, customers: 2.5, staff: null }, TODAY)).ok).toBe(false);
    const rows = await memoryStore.dayActuals((await biz()).id, "2026-12-01", "2026-12-31");
    expect(rows).toEqual([{ day: "2026-12-14", revenueGross: 1100.5, customers: 140, staff: 2, source: "user_provided" }]);
  });

  it("uses the sales tracker's takings when every product sold has a price, and an entered figure wins", async () => {
    await completeCafeOnboarding(memoryStore, base, TODAY);
    const b = await biz();
    const [bun, cake] = await memoryStore.saveOfferings(b.id, [
      { name: "Bun", category: null, unitPrice: 3, madeAhead: true },
      { name: "Cake", category: null, unitPrice: null, madeAhead: true },
    ]);
    await memoryStore.upsertSales(b.id, [
      { day: "2026-12-14", offeringId: bun!.id, sold: 100, unsold: 0 },
      { day: "2026-12-15", offeringId: bun!.id, sold: 50, unsold: 0 },
      { day: "2026-12-15", offeringId: cake!.id, sold: 5, unsold: 0 },
      { day: "2026-12-16", offeringId: bun!.id, sold: 80, unsold: 0 },
    ], "manual");
    await saveDayActual(memoryStore, { day: "2026-12-16", revenueGross: 999, customers: null, staff: null }, TODAY);
    const rows = await backtestRows(memoryStore, b.id, TODAY);
    expect(rows.find((r) => r.day === "2026-12-14")!.trackerRevenueGross).toBe(300);
    expect(rows.find((r) => r.day === "2026-12-15")!.trackerRevenueGross).toBeNull(); // cake has no price
    const r = await loadRiskSetup(memoryStore);
    if (!r.ok) throw new Error(r.error);
    const bt = backtestOn(r.setup, rows);
    const d16 = bt.days.find((d) => d.day === "2026-12-16")!;
    expect(d16.actual.revenueNet).toBeCloseTo(999 / 1.24, 2);
    expect(bt.days.find((d) => d.day === "2026-12-15")!.actual.revenueNet).toBeNull();
  });
});

describe("explain on every simulation", () => {
  it("comes with the result, for today and the change", async () => {
    await completeCafeOnboarding(memoryStore, base, TODAY);
    const r = await runScenario(memoryStore, { kind: "staffing", changes: [{ kind: "set_staff", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, staff: 1 }] }, "Cut");
    if (!r.ok) throw new Error(r.error);
    expect(r.explain.baseline.operatingProfit.terms.length).toBe(5);
    expect(r.explain.scenario!.labourCost.value).toBeLessThan(r.explain.baseline.labourCost.value);
    expect(r.result.drivers[0]!.uncertaintyShare).toBeGreaterThan(0);
  });
});

describe("strings", () => {
  it("every lever, figure and readout has a label in all three languages", () => {
    for (const t of [en, et, ru]) {
      for (const k of ["customers", "spendPerCustomer", "prices", "ingredientCost", "wages", "fixedCosts", "throughput", "runningCost", "waitPatience", "slowServiceLoss"])
        expect(t.risks.sensitivity.levers[k]?.name).toBeTruthy();
      for (const k of ["coversServed", "revenue", "foodCost", "labourCost", "runningCost", "fixedCosts", "operatingProfit"]) {
        expect(t.risks.explain.figures[k]).toBeTruthy();
        expect(t.risks.explain.formulas[k]).toBeTruthy();
      }
      for (const k of ["not_enough_days", "ranges_too_narrow", "ranges_too_wide", "predicts_too_high", "predicts_too_low", "profile_too_high", "profile_too_low", "looks_calibrated"]) expect(t.risks.backtest.readout[k]).toBeTruthy();
      for (const k of ["rent_monthly", "other_fixed_costs_monthly", "cash_reserves"]) {
        expect(t.profile.facts[k]).toBeTruthy();
        expect(t.edit.questions[k]?.title).toBeTruthy();
      }
    }
  });
});
