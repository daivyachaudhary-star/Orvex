import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding, joinWaitlist } from "../src/lib/onboarding/complete";
import { cafeFactsToEngineInput } from "../src/lib/onboarding/cafe";

const base = {
  businessName: "Kohvik Lumi",
  region: "EE",
  city: "Tallinn",
  openingHours: null,
  customersPerDay: { weekday: 90, weekend: 120 },
  avgSpendGross: 8.5,
  revenueMonthlyGross: null,
  staffOnShift: null,
  staffHourlyCost: 15,
  fixedCostsMonthly: null,
  foodCostPercent: null,
  goals: ["right_staffing"],
};

beforeEach(() => resetMemoryStore());

describe("completeCafeOnboarding (demo store)", () => {
  it("saves an active café with tagged facts and goals that feed the engine", async () => {
    const res = await completeCafeOnboarding(memoryStore, base, "2026-12-11");
    expect(res).toEqual({ ok: true });
    const biz = (await memoryStore.getMyBusiness())!;
    expect(biz).toMatchObject({ name: "Kohvik Lumi", industry: "cafe_restaurant", economicModel: "capacity_service", country: "EE", status: "active" });
    const facts = await memoryStore.currentFacts(biz.id);
    expect(facts.find((f) => f.key === "customers_per_day")!.source).toBe("user_provided");
    expect(facts.find((f) => f.key === "opening_hours")!.source).toBe("default");
    expect(await memoryStore.goals(biz.id)).toEqual(["right_staffing"]);
    expect(() => cafeFactsToEngineInput(biz, facts)).not.toThrow();
  });

  it("rejects invalid answers without saving anything", async () => {
    const res = await completeCafeOnboarding(memoryStore, { ...base, avgSpendGross: -1 }, "2026-12-11");
    expect(res).toMatchObject({ ok: false, error: "invalid" });
    expect(await memoryStore.getMyBusiness()).toBeNull();
  });

  it("refuses to save a café without a town or city, even if the form is bypassed", async () => {
    for (const city of [undefined, "", "   "]) {
      const res = await completeCafeOnboarding(memoryStore, { ...base, city }, "2026-12-11");
      expect(res).toMatchObject({ ok: false, error: "invalid", detail: "city" });
    }
    expect(await memoryStore.getMyBusiness()).toBeNull();
  });

  it("saves the town or city on the location", async () => {
    await completeCafeOnboarding(memoryStore, { ...base, city: "  Tartu " }, "2026-12-11");
    const db = (globalThis as unknown as { __orvexDemoDb: { locations: Array<{ city?: string }> } }).__orvexDemoDb;
    expect(db.locations.map((l) => l.city)).toEqual(["Tartu"]);
  });

  it("keeps old fact versions when a value changes", async () => {
    await completeCafeOnboarding(memoryStore, base, "2026-12-11");
    const biz = (await memoryStore.getMyBusiness())!;
    await memoryStore.recordFacts(biz.id, [{ key: "staff_hourly_cost", value: 16, unit: "EUR/staff-hour", source: "user_provided" }]);
    const cur = (await memoryStore.currentFacts(biz.id)).find((f) => f.key === "staff_hourly_cost")!;
    expect(cur).toMatchObject({ value: 16, version: 2 });
  });
});

describe("joinWaitlist", () => {
  it("registers a not-yet-supported industry and refuses a supported one", async () => {
    expect(await joinWaitlist(memoryStore, "salon_beauty", "Studio Mari")).toEqual({ ok: true });
    expect(await memoryStore.getMyBusiness()).toMatchObject({ industry: "salon_beauty", status: "waitlist" });
    expect(await joinWaitlist(memoryStore, "cafe_restaurant", "x")).toMatchObject({ ok: false });
    expect(await joinWaitlist(memoryStore, "nope", "x")).toMatchObject({ ok: false });
  });
});
