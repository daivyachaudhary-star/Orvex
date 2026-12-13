import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { cafeFactsToEngineInput } from "../src/lib/onboarding/cafe";
import { EDITABLE, buildEditedFact, formValue, findEditable } from "../src/lib/profile/editable";
import { updateProfileFact } from "../src/lib/profile/update";
import { runScenario } from "../src/lib/simulate/run";
import { en } from "../src/i18n/en";

const answers = {
  businessName: "Kohvik Lumi",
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
};
const TODAY = "2026-12-12";

beforeEach(async () => {
  resetMemoryStore();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
});

async function facts() {
  const biz = (await memoryStore.getMyBusiness())!;
  return { biz, facts: await memoryStore.currentFacts(biz.id) };
}

describe("editing a profile number", () => {
  it("replaces an assumed value with the owner's own, as a new version", async () => {
    expect((await facts()).facts.find((f) => f.key === "staff_hourly_cost")).toMatchObject({ source: "default", version: 1 });
    expect(await updateProfileFact(memoryStore, "staff_hourly_cost", 16.5, TODAY)).toEqual({ ok: true });
    const f = (await facts()).facts.find((x) => x.key === "staff_hourly_cost")!;
    expect(f).toMatchObject({ value: 16.5, source: "user_provided", version: 2, asOf: TODAY, unit: "EUR/staff-hour" });
    expect(f.basis).toBeUndefined();
  });

  it("stores percentages as shares and pairs as pairs", async () => {
    await updateProfileFact(memoryStore, "food_cost_share", 28, TODAY);
    await updateProfileFact(memoryStore, "customers_per_day", { weekday: 95, weekend: 130 }, TODAY);
    const { facts: fs } = await facts();
    expect(fs.find((f) => f.key === "food_cost_share")!.value).toBeCloseTo(0.28);
    expect(fs.find((f) => f.key === "customers_per_day")!.value).toEqual({ weekday: 95, weekend: 130 });
  });

  it("refuses bad values and saves nothing", async () => {
    expect(await updateProfileFact(memoryStore, "staff_hourly_cost", -3, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await updateProfileFact(memoryStore, "staff_on_shift", { weekday: 1.5, weekend: 2 }, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await updateProfileFact(memoryStore, "opening_hours", { weekday: "closed", saturday: "closed", sunday: "closed" }, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await updateProfileFact(memoryStore, "demand_day_shape", [1, 2], TODAY)).toEqual({ ok: false, error: "invalid" });
    expect((await facts()).facts.every((f) => f.version === 1)).toBe(true);
  });

  it("feeds optional numbers into the engine in place of its defaults", async () => {
    await updateProfileFact(memoryStore, "covers_per_staff_hour", 18, TODAY);
    await updateProfileFact(memoryStore, "running_cost_per_open_hour", 3, TODAY);
    const { biz, facts: fs } = await facts();
    const input = cafeFactsToEngineInput(biz, fs);
    expect(input.assumptions.coversPerStaffHour).toMatchObject({ value: 18, source: "user_provided" });
    expect(input.runningCostPerOpenHour).toMatchObject({ value: 3, source: "user_provided" });
    const r = await runScenario(memoryStore, { kind: "hours", changes: [{ kind: "set_hours", days: ["sun"], closed: true, open: 10, close: 16 }] }, "x");
    if (!r.ok) throw new Error(r.error);
    expect(r.result.assumptionsUsed.find((a) => a.key === "coversPerStaffHour")!.source).toBe("user_provided");
  });

  it("lets the owner set the service-quality effect: wait patience in minutes, loss as a percentage", async () => {
    expect((await updateProfileFact(memoryStore, "wait_patience_minutes", 6, TODAY)).ok).toBe(true);
    expect((await updateProfileFact(memoryStore, "slow_service_loss", 20, TODAY)).ok).toBe(true);
    expect(await updateProfileFact(memoryStore, "slow_service_loss", 140, TODAY)).toEqual({ ok: false, error: "invalid" });
    const { biz, facts: fs } = await facts();
    const input = cafeFactsToEngineInput(biz, fs);
    expect(input.assumptions.waitPatienceMinutes).toMatchObject({ value: 6, source: "user_provided" });
    expect(input.assumptions.slowServiceLoss).toMatchObject({ value: 0.2, source: "user_provided" });
    const r = await runScenario(memoryStore, { kind: "staffing", changes: [{ kind: "set_staff", days: ["mon"], fromHour: 12, toHour: 14, staff: 1 }] }, "x");
    if (!r.ok) throw new Error(r.error);
    expect(r.result.assumptionsUsed.find((a) => a.key === "slowServiceLoss")).toMatchObject({ value: 0.2, source: "user_provided" });
  });

  it("prefills the form with the middle of an assumed range", () => {
    expect(formValue(findEditable("customers_per_day")!, { weekday: { low: 70, mode: 120, high: 180 }, weekend: 140 })).toEqual({ weekday: 120, weekend: 140 });
    expect(formValue(findEditable("food_cost_share")!, { low: 0.28, mode: 0.32, high: 0.38 })).toBe(32);
    expect(buildEditedFact("nope", 1, "EUR", TODAY)).toEqual({ ok: false });
  });

  it("has a label for every editable number", () => {
    for (const e of EDITABLE) expect(en.profile.facts[e.key], e.key).toBeTruthy();
  });
});
