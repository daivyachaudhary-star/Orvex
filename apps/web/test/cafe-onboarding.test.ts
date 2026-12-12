import { describe, expect, it } from "vitest";
import { cafeHourly } from "@platform/engines";
import {
  CafeAnswersSchema,
  buildCafeFacts,
  cafeFactsToEngineInput,
  revenueCrossCheck,
  basisCode,
  type CafeAnswers,
} from "../src/lib/onboarding/cafe";

const TODAY = "2026-12-11";

const skippedAll: CafeAnswers = {
  businessName: "Test Café",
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

const answeredAll: CafeAnswers = {
  businessName: "Test Café",
  region: "EE",
  city: "Tallinn",
  openingHours: { weekday: { open: 7, close: 17 }, saturday: { open: 9, close: 15 }, sunday: "closed" },
  customersPerDay: { weekday: 100, weekend: 80 },
  avgSpendGross: 7.44,
  revenueMonthlyGross: 13_000,
  staffOnShift: { weekday: 2, weekend: 1 },
  staffHourlyCost: 15,
  fixedCostsMonthly: 2600,
  foodCostPercent: 30,
  goals: ["more_profit", "right_staffing"],
};

describe("buildCafeFacts", () => {
  it("tags every skipped answer as an assumed default with a basis", () => {
    const facts = buildCafeFacts(skippedAll, TODAY);
    expect(facts.length).toBeGreaterThanOrEqual(9);
    for (const f of facts) {
      expect(f.source).toBe("default");
      expect(f.basis).toBeTruthy();
    }
    // Every default's explanation can be shown translated.
    for (const f of facts) expect(basisCode(f.basis!), f.key).not.toBeNull();
    expect(basisCode(buildCafeFacts({ ...skippedAll, region: "OTHER_EU" }, TODAY).find((f) => f.key === "vat_rate")!.basis!)).toBe("vatEU");
    // No made-up revenue: it is only a cross-check.
    expect(facts.find((f) => f.key === "revenue_monthly_gross")).toBeUndefined();
  });

  it("tags the owner's answers as user_provided with today's date", () => {
    const facts = buildCafeFacts(answeredAll, TODAY);
    const own = facts.filter((f) => f.source === "user_provided");
    expect(own.map((f) => f.key).sort()).toEqual(
      ["avg_spend_gross", "customers_per_day", "fixed_costs_monthly", "food_cost_share", "opening_hours", "revenue_monthly_gross", "staff_hourly_cost", "staff_on_shift"].sort(),
    );
    own.forEach((f) => expect(f.asOf).toBe(TODAY));
    expect(facts.find((f) => f.key === "food_cost_share")!.value).toBe(0.3);
    // VAT and the day shape are always assumptions in onboarding.
    expect(facts.find((f) => f.key === "vat_rate")!.source).toBe("default");
    expect(facts.find((f) => f.key === "demand_day_shape")!.source).toBe("default");
  });
});

describe("cafeFactsToEngineInput", () => {
  const biz = { name: "Test Café", currency: "EUR", timezone: "Europe/Tallinn" };

  it("builds a valid engine input from owner answers, with hand-checkable numbers", () => {
    const input = cafeFactsToEngineInput(biz, buildCafeFacts(answeredAll, TODAY));
    expect(input.openingHours.value.map((b) => b.days)).toEqual([["mon", "tue", "wed", "thu", "fri"], ["sat"]]);
    // Daily covers are preserved after spreading over the hours.
    const weekdayCovers = input.demand[0]!.coversByHour.reduce((a, b) => a + b, 0);
    expect(weekdayCovers).toBeCloseTo(100, 6);
    expect(input.demand[0]!.coversByHour[6]).toBe(0); // closed before 7
    // 7.44 incl. 24% VAT = 6.00 net
    expect(input.avgTicketNet.value).toBeCloseTo(6, 6);
    // 2600/month × 12 / 52 = 600/week
    expect(input.fixedCostsWeekly.value).toBeCloseTo(600, 6);
    expect(input.staffing.value[1]).toEqual({ days: ["sat"], fromHour: 9, toHour: 15, staff: 1 });
  });

  it("carries default uncertainty into the engine and the engine runs on defaults alone", () => {
    const input = cafeFactsToEngineInput(biz, buildCafeFacts(skippedAll, TODAY));
    expect(input.avgTicketNet.source).toBe("default");
    expect(input.assumptions.demandLevel?.source).toBe("default");
    const result = cafeHourly.simulateCafe(input, { name: "No change", changes: [] }, { runs: 200 });
    expect(result.source).toBe("simulated");
    expect(result.assumptionsUsed.some((a) => a.source === "default")).toBe(true);
  });

  it("refuses to build without required facts", () => {
    expect(() => cafeFactsToEngineInput(biz, [])).toThrow(/Missing fact/);
  });
});

describe("answers validation and cross-check", () => {
  it("rejects closing before opening and an empty name", () => {
    const bad = { ...answeredAll, businessName: " ", openingHours: { weekday: { open: 18, close: 8 }, saturday: "closed", sunday: "closed" } };
    const r = CafeAnswersSchema.safeParse(bad);
    expect(r.success).toBe(false);
  });

  it("is quiet when customers × spend roughly match revenue, and speaks up when they don't", () => {
    // 100×5 + 80×1 = 580/week × 52/12 × 7.44 ≈ 18,699/month
    expect(revenueCrossCheck({ ...answeredAll, revenueMonthlyGross: 18_000 })).toBeNull();
    expect(revenueCrossCheck({ ...answeredAll, revenueMonthlyGross: 5_000 })).toEqual({ implied: 18699, given: 5_000 });
    expect(revenueCrossCheck(skippedAll)).toBeNull();
  });
});
