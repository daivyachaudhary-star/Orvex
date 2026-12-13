import { describe, expect, it } from "vitest";
import { cafeHourly } from "../src";
import { sampleCafe, scenarios } from "../fixtures/sample-cafe";

const { simulateCafe, priceFactors, DEFAULTS } = cafeHourly;
const u = (value: number | { low: number; mode: number; high: number }) => ({ value, source: "user_provided" as const });
const RUNS = { runs: 400 };

/** Same two-hour Monday café as the main tests: 10 and 30 covers, €5 spend, 30% food cost, 20 covers per person per hour. */
function tinyCafe(over: { capacity?: number; elasticity?: number } = {}) {
  const covers = new Array(24).fill(0);
  covers[9] = 10;
  covers[10] = 30;
  return {
    business: { name: "Tiny", currency: "EUR" },
    openingHours: { ...u(0), value: [{ days: ["mon"], open: 9, close: 11 }] },
    demand: [{ days: ["mon"], coversByHour: covers, source: "verified" }],
    staffing: { ...u(0), value: [{ days: ["mon"], fromHour: 9, toHour: 11, staff: 1 }] },
    avgTicketNet: u(5),
    foodCostShare: u(0.3),
    staffHourlyCost: u(10),
    fixedCostsWeekly: u(100),
    runningCostPerOpenHour: u(2),
    assumptions: {
      demandLevel: u(1),
      hourlyNoiseCv: u(0),
      coversPerStaffHour: u(over.capacity ?? 20),
      closedHourRecapture: u(0.5),
      newHourDemandFactor: u(0.5),
      slowServiceLoss: u(0),
      ...(over.elasticity !== undefined ? { priceElasticity: u(over.elasticity) } : {}),
    },
  };
}
const price = (priceChange: number, salesShare?: number) => ({
  name: "price",
  changes: [{ kind: "set_price", priceChange, ...(salesShare !== undefined ? { salesShare: u(salesShare) } : {}) }],
});

describe("pricing: the demand formula", () => {
  it("+10% at elasticity -1 sells 1/1.1 of the items and keeps revenue flat", () => {
    const f = priceFactors(0.1, 1, -1);
    expect(f.itemsSold).toBeCloseTo(1 / 1.1, 10);
    expect(f.volume).toBeCloseTo(1 / 1.1, 10);
    expect(f.spend).toBeCloseTo(1.1, 10);
    expect(f.volume * f.spend).toBeCloseTo(1, 10);
  });

  it("repricing half the menu moves half the volume", () => {
    // items sold 1/1.2; volume 0.5 + 0.5/1.2 = 0.91667; spend (0.5 + 0.5) / 0.91667 = 1.0909
    const f = priceFactors(0.2, 0.5, -1);
    expect(f.volume).toBeCloseTo(0.5 + 0.5 / 1.2, 10);
    expect(f.spend).toBeCloseTo(1 / (0.5 + 0.5 / 1.2), 10);
  });

  it("elasticity 0 means nobody reacts", () => {
    expect(priceFactors(0.15, 1, 0)).toEqual({ volume: 1, spend: 1.15, itemsSold: 1 });
  });
});

describe("pricing: hand-checked weeks", () => {
  it("+10% on the whole menu, no capacity limit, elasticity -1: profit +€5.45", () => {
    // Baseline: 40 covers × €5 = €200 sales, food €60.
    // With +10%: 40/1.1 = 36.36 covers × €5.50 = €200 sales, food 36.36 × €1.50 = €54.55. Staff and running unchanged.
    const r = simulateCafe(tinyCafe({ capacity: 100, elasticity: -1 }), price(0.1), RUNS);
    expect(r.baseline.revenue!.p50).toBe(200);
    expect(r.scenario.revenue!.p50).toBe(200);
    expect(r.scenario.foodCost!.p50).toBe(54.55);
    expect(r.delta.operatingProfit).toMatchObject({ p10: 5.45, p50: 5.45, p90: 5.45, probabilityPositive: 1 });
    expect(r.scenario.coversServed!.p50).toBe(36);
    expect(r.scenario.avgSpendPerCover!.p50).toBe(5.5);
    expect(r.verdict).toBe("likely_better");
  });

  it("break-even is the textbook margin rule: +10% at 70% gross margin may lose 12.5% of items", () => {
    // Profit ∝ items × (price − food cost): 1 × (1 − 0.3) = q × (1.1 − 0.3) → q = 0.875 → e = ln 0.875 / ln 1.1 = −1.4010.
    const r = simulateCafe(tinyCafe({ capacity: 100, elasticity: -1 }), price(0.1), RUNS);
    expect(r.detail.pricing!.breakEvenItemsSoldChange).toBeCloseTo(-0.125, 4);
    expect(r.detail.pricing!.breakEvenElasticity).toBeCloseTo(Math.log(0.875) / Math.log(1.1), 3);
    expect(r.detail.pricing!.elasticitySource).toBe("user_provided");
  });

  it("when the busy hour is already full, a rise loses only the customers who were turned away: +€11.36", () => {
    // 09: 10/1.1 = 9.09 covers × €5.50 = €50, food €13.64. 10: 30/1.1 = 27.3 demand, still capped at 20 → €110, food €30.
    // Sales 150 → 160 (+10), food 45 → 43.64 (−1.36).
    const r = simulateCafe(tinyCafe({ elasticity: -1 }), price(0.1), RUNS);
    expect(r.delta.revenue!.p50).toBe(10);
    expect(r.delta.operatingProfit!.p50).toBe(11.36);
    expect(r.scenario.coversLostToCapacity!.p50).toBe(7);
  });

  it("raising part of the menu (half of sales) by 20% at elasticity -1: +€5", () => {
    // Covers 40 × 0.91667 = 36.67; sales 36.67 × €5 × 1.0909 = €200; food 36.67 × €1.50 = €55 (was €60).
    const r = simulateCafe(tinyCafe({ capacity: 100, elasticity: -1 }), price(0.2, 0.5), RUNS);
    expect(r.delta.revenue!.p50).toBe(0);
    expect(r.delta.operatingProfit!.p50).toBe(5);
    expect(r.assumptionsUsed.find((a) => a.key === "priceSalesShare")).toMatchObject({ value: 0.5, source: "user_provided" });
  });

  it("a 10% cut when the busy hour is full loses money even with eager customers (elasticity -2): −€7.96", () => {
    // Items × 0.9^−2 = 1.2346. 09: 12.35 covers; 10: 37.0 demand capped at 20. Sales 32.35 × €4.50 = €145.56, food €48.52.
    // Δ = (145.56 − 150) − (48.52 − 45) = −4.44 − 3.52 = −7.96.
    const r = simulateCafe(tinyCafe({ elasticity: -2 }), price(-0.1), RUNS);
    expect(r.delta.operatingProfit!.p50).toBe(-7.96);
    expect(r.verdict).toBe("likely_worse");
  });
});

describe("pricing: honesty about the guess", () => {
  it("without the owner's own elasticity, uses the cited default range and says so loudly", () => {
    const r = simulateCafe(sampleCafe, price(0.1));
    const a = r.assumptionsUsed.find((x) => x.key === "priceElasticity")!;
    expect(a.source).toBe("default");
    expect(a.value).toEqual(DEFAULTS.priceElasticity.value);
    expect(a.basis).toMatch(/Andreyeva/);
    const codes = r.warnings.map((w) => w.code);
    expect(codes).toContain("PRICE_REACTION_ASSUMED");
    expect(r.warnings.find((w) => w.code === "PRICE_REACTION_ASSUMED")!.severity).toBe("serious");
  });

  it("holds back a verdict when the break-even sits inside the guessed range", () => {
    const r = simulateCafe(sampleCafe, price(0.1));
    const be = r.detail.pricing!.breakEvenElasticity!;
    expect(be).toBeGreaterThan(DEFAULTS.priceElasticity.value.low);
    expect(be).toBeLessThan(DEFAULTS.priceElasticity.value.high);
    expect(r.verdict).toBe("uncertain");
    expect(r.warnings.map((w) => w.code)).toContain("PRICE_VERDICT_HELD_BACK");
  });

  it("names elasticity as the assumption that moves the answer most", () => {
    const r = simulateCafe(sampleCafe, price(0.1));
    expect(r.drivers[0]!.key).toBe("priceElasticity");
    expect(r.drivers[0]!.atLow).toBeLessThan(0);
    expect(r.drivers[0]!.atHigh).toBeGreaterThan(0);
  });

  it("p10 ≤ p50 ≤ p90 and the range is wide when the reaction is a guess", () => {
    const d = simulateCafe(sampleCafe, price(0.1)).delta.operatingProfit!;
    expect(d.p10).toBeLessThan(d.p50);
    expect(d.p50).toBeLessThan(d.p90);
    expect(d.p10).toBeLessThan(0);
    expect(d.p90).toBeGreaterThan(0);
  });

  it("flags changes larger than ±25% as outside what studies measure", () => {
    const r = simulateCafe(sampleCafe, price(0.3), RUNS);
    expect(r.warnings.map((w) => w.code)).toContain("PRICE_CHANGE_LARGE");
  });

  it("break-even is left out when the scenario mixes price with other changes", () => {
    const r = simulateCafe(
      tinyCafe({ elasticity: -1 }),
      { name: "mix", changes: [...price(0.1).changes, { kind: "set_staff", days: ["mon"], fromHour: 10, toHour: 11, staff: 2 }] },
      RUNS,
    );
    expect(r.detail.pricing!.breakEvenElasticity).toBeNull();
  });
});

describe("pricing: does not disturb other scenarios", () => {
  it("a staffing scenario gives identical numbers whether or not an elasticity is on file", () => {
    const withE = { ...sampleCafe, assumptions: { ...sampleCafe.assumptions, priceElasticity: u(-1.2) } };
    const a = simulateCafe(sampleCafe, scenarios.oneStaffWeekdayAfternoons);
    const b = simulateCafe(withE, scenarios.oneStaffWeekdayAfternoons);
    expect(b.delta).toEqual(a.delta);
    expect(b.assumptionsUsed.find((x) => x.key === "priceElasticity")).toBeUndefined();
    expect(a.detail.pricing).toBeUndefined();
  });
});

describe("pricing: input validation", () => {
  it("rejects two price changes in one scenario", () => {
    expect(() => simulateCafe(sampleCafe, { name: "x", changes: [...price(0.1).changes, ...price(0.05).changes] })).toThrow();
  });
  it("rejects a sales share above 1 or at 0", () => {
    expect(() => simulateCafe(sampleCafe, price(0.1, 1.2))).toThrow();
    expect(() => simulateCafe(sampleCafe, price(0.1, 0))).toThrow();
  });
  it("rejects a positive elasticity and a zero price change", () => {
    expect(() => simulateCafe(tinyCafe({ elasticity: 0.5 }), price(0.1))).toThrow();
    expect(() => simulateCafe(sampleCafe, price(0))).toThrow();
  });
  it("rejects price changes outside −50% … +100%", () => {
    expect(() => simulateCafe(sampleCafe, price(-0.6))).toThrow();
    expect(() => simulateCafe(sampleCafe, price(1.5))).toThrow();
  });
});
