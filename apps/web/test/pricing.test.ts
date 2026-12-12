import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { cafeFactsToEngineInput, elasticityFromTest } from "../src/lib/onboarding/cafe";
import { buildEditedFact, formValue, findEditable, ASSUMPTION_FACT } from "../src/lib/profile/editable";
import { updateProfileFact } from "../src/lib/profile/update";
import { runScenario } from "../src/lib/simulate/run";
import { draftProblems, draftToEngineScenario, presetsFor, type ScenarioDraft } from "../src/lib/simulate/scenario";
import { en } from "../src/i18n/en";

const answers = {
  businessName: "Kohvik Lumi",
  region: "EE",
  city: "Tallinn",
  openingHours: { weekday: { open: 8, close: 18 }, saturday: { open: 9, close: 17 }, sunday: "closed" },
  customersPerDay: { weekday: 120, weekend: 140 },
  avgSpendGross: 8.5,
  revenueMonthlyGross: null,
  staffOnShift: { weekday: 2, weekend: 2 },
  staffHourlyCost: 15,
  fixedCostsMonthly: null,
  foodCostPercent: null,
  goals: [],
};
const TODAY = "2026-12-12";
const price = (percent: number, scope: "all" | "part" = "all", sharePercent = 100): ScenarioDraft => ({
  kind: "price",
  changes: [{ kind: "set_price", percent, scope, sharePercent }],
});

beforeEach(async () => {
  resetMemoryStore();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
});

describe("price drafts", () => {
  it("become the engine's set_price, as shares; the whole menu sends no share", () => {
    expect(draftToEngineScenario(price(10), "x").changes).toEqual([{ kind: "set_price", priceChange: 0.1 }]);
    expect(draftToEngineScenario(price(-5, "part", 60), "x").changes).toEqual([
      { kind: "set_price", priceChange: -0.05, salesShare: { value: 0.6, source: "user_provided" } },
    ]);
  });

  it("catch a zero change, a change beyond ±30%, a bad share and two price changes", () => {
    expect(draftProblems(price(0)).map((p) => p.problem)).toEqual(["priceZero"]);
    expect(draftProblems(price(40)).map((p) => p.problem)).toEqual(["priceRange"]);
    expect(draftProblems(price(10, "part", 0)).map((p) => p.problem)).toEqual(["shareRange"]);
    const two: ScenarioDraft = { kind: "price", changes: [...price(5).changes, ...price(10).changes] };
    expect(draftProblems(two).map((p) => p.problem)).toContain("onePrice");
  });

  it("are offered as ready-made ideas", async () => {
    const s = await loadToday();
    const ids = presetsFor(s).filter((p) => p.kind === "price").map((p) => p.id);
    expect(ids).toEqual(["priceAllPlus5", "priceAllPlus10", "priceDrinksPlus10", "priceAllMinus5"]);
    for (const id of ids) expect(en.simulate.presets[id], id).toBeTruthy();
  });
});

describe("running a price change", () => {
  it("uses the assumed elasticity, warns, holds back the verdict and explains the guess", async () => {
    const r = await runScenario(memoryStore, price(10), "+10%");
    if (!r.ok) throw new Error(r.error);
    expect(r.result.verdict).toBe("uncertain");
    const codes = r.result.warnings.map((w) => w.code);
    expect(codes).toContain("PRICE_REACTION_ASSUMED");
    expect(codes).toContain("PRICE_VERDICT_HELD_BACK");
    expect(r.result.drivers[0]!.key).toBe("priceElasticity");
    const e = r.result.assumptionsUsed.find((a) => a.key === "priceElasticity")!;
    expect(r.bases[e.basis!]).toEqual({ code: "priceElasticity", values: {} });
    // +10% at a 30% food cost: −12.5% items sold by the margin rule; a little more room here, because
    // in its busiest hours this café already turns customers away, and losing those costs nothing.
    const be = r.result.detail.pricing!.breakEvenItemsSoldChange!;
    expect(be).toBeLessThanOrEqual(-0.125);
    expect(be).toBeGreaterThan(-0.14);
    // The assumptions list links the guess to where the owner can replace it.
    expect(ASSUMPTION_FACT.priceElasticity).toBe("price_test");
  });
});

describe("the owner's own price test", () => {
  it("turns +10% price, −6% items into elasticity ln(0.94)/ln(1.1) = −0.649", () => {
    expect(elasticityFromTest(0.1, -0.06)).toBeCloseTo(Math.log(0.94) / Math.log(1.1), 10);
    expect(elasticityFromTest(0.1, -0.06)).toBeCloseTo(-0.6492, 4);
    // A rise that sold more is noise, read as "nobody reacted".
    expect(elasticityFromTest(0.1, 0.03)).toBe(0);
  });

  it("is entered in percent, saved as shares, and shown back in percent", () => {
    const built = buildEditedFact("price_test", { priceChange: 10, itemsSoldChange: -6 }, "EUR", TODAY);
    expect(built).toMatchObject({ ok: true, fact: { key: "price_test", value: { priceChange: 0.1, itemsSoldChange: -0.06 }, source: "user_provided" } });
    expect(formValue(findEditable("price_test")!, { priceChange: 0.1, itemsSoldChange: -0.06 })).toEqual({ priceChange: 10, itemsSoldChange: -6 });
    expect(buildEditedFact("price_test", { priceChange: 1, itemsSoldChange: -1 }, "EUR", TODAY)).toEqual({ ok: false });
  });

  it("replaces the guess in every price simulation, widened ±50%, and is marked as the owner's", async () => {
    expect(await updateProfileFact(memoryStore, "price_test", { priceChange: 10, itemsSoldChange: -6 }, TODAY)).toEqual({ ok: true });
    const biz = (await memoryStore.getMyBusiness())!;
    const input = cafeFactsToEngineInput(biz, await memoryStore.currentFacts(biz.id));
    expect(input.assumptions.priceElasticity).toMatchObject({ source: "user_provided", value: { low: -0.9738, mode: -0.6492, high: -0.3246 } });

    const r = await runScenario(memoryStore, price(10), "+10%");
    if (!r.ok) throw new Error(r.error);
    const codes = r.result.warnings.map((w) => w.code);
    expect(codes).not.toContain("PRICE_REACTION_ASSUMED");
    expect(codes).not.toContain("PRICE_VERDICT_HELD_BACK");
    expect(r.result.detail.pricing!.elasticitySource).toBe("user_provided");
    const e = r.result.assumptionsUsed.find((a) => a.key === "priceElasticity")!;
    expect(r.bases[e.basis!]).toEqual({ code: "priceTestOwn", values: { p: "+10", q: "-6" } });
  });
});

async function loadToday() {
  const { loadSimulationSetup } = await import("../src/lib/simulate/run");
  const s = await loadSimulationSetup(memoryStore);
  if (!s.ok) throw new Error(s.error);
  return s.today;
}
