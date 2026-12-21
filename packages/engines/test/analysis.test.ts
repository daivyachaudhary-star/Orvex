import { describe, expect, it } from "vitest";
import { cafeHourly } from "../src/index";
import { sampleCafe } from "../fixtures/sample-cafe";

const { sensitivity, explainWeek, survival, backtest, simulateCafe, WEEKS_PER_MONTH } = cafeHourly;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;
const cut = { name: "Cut", changes: [{ kind: "set_staff", days: [...WEEKDAYS], fromHour: 14, toHour: 18, staff: 1 }] };

describe("sensitivity", () => {
  it("ranks levers by swing on today's monthly profit, and the base is the most-likely month", () => {
    const s = sensitivity(sampleCafe);
    expect(s.measures).toBe("profit");
    for (let i = 1; i < s.items.length; i++) expect(s.items[i - 1]!.swing).toBeGreaterThanOrEqual(s.items[i]!.swing);
    const e = explainWeek(sampleCafe);
    expect(s.base).toBeCloseTo(e.baseline.operatingProfit.value * WEEKS_PER_MONTH, 0);
    // 10% dearer ingredients must cost money; 5% fewer customers must too.
    const ing = s.items.find((i) => i.key === "ingredientCost")!;
    expect(ing.changeAtHigh).toBeLessThan(0);
    expect(s.items.find((i) => i.key === "customers")!.changeAtLow).toBeLessThan(0);
  });

  it("says queue behaviour moves nothing today: it only matters when staffing changes", () => {
    const s = sensitivity(sampleCafe);
    expect(s.flat).toEqual(expect.arrayContaining(["waitPatience", "slowServiceLoss"]));
    const c = sensitivity(sampleCafe, cut);
    expect(c.measures).toBe("change");
    expect(c.items.map((i) => i.key)).toContain("slowServiceLoss");
    expect(c.items.map((i) => i.key)).not.toContain("prices");
  });

  it("a price rise with customers reacting gains less than the same rise in spend with nobody reacting", () => {
    const s = sensitivity(sampleCafe);
    const price = s.items.find((i) => i.key === "prices")!;
    const spend = s.items.find((i) => i.key === "spendPerCustomer")!;
    expect(price.changeAtHigh).toBeGreaterThan(0);
    expect(price.changeAtHigh).toBeLessThan(spend.changeAtHigh);
  });
});

describe("explainWeek", () => {
  it("every figure adds up from its terms", () => {
    for (const fig of [explainWeek(sampleCafe).baseline, explainWeek(sampleCafe, cut).scenario!]) {
      const v = (k: string, f = fig.operatingProfit) => f.terms.find((t) => t.key === k)!.value;
      expect(fig.operatingProfit.value).toBeCloseTo(v("revenue") - v("foodCost") - v("labourCost") - v("runningCost") - v("fixedCosts"), 1);
      expect(fig.labourCost.value).toBeCloseTo(v("staffHours", fig.labourCost) * v("staffHourlyCost", fig.labourCost), 1);
      expect(fig.revenue.value).toBeCloseTo(v("coversServed", fig.revenue) * v("avgTicketNet", fig.revenue), 0);
    }
  });

  it("labels inputs with their sources and worked-out values as simulated", () => {
    const e = explainWeek(sampleCafe).baseline;
    expect(e.operatingProfit.terms.find((t) => t.key === "revenue")!.source).toBe("simulated");
    expect(e.labourCost.terms.find((t) => t.key === "staffHourlyCost")!.source).toBe("user_provided");
    expect(e.foodCost.terms.find((t) => t.key === "foodCostShare")!.source).toBe("default");
  });

  it("is close to the simulation's p50", () => {
    const r = simulateCafe(sampleCafe, { name: "Today", changes: [] });
    const e = explainWeek(sampleCafe).baseline;
    expect(Math.abs(e.operatingProfit.value - r.baseline.operatingProfit!.p50) / r.baseline.operatingProfit!.p50).toBeLessThan(0.05);
  });
});

describe("survival", () => {
  it("never guesses a runway without cash reserves", () => {
    expect(survival(sampleCafe, { salesDrop: 0.5 }).runwayMonths).toBeNull();
  });

  it("works out months of cash when the stressed month loses money", () => {
    const s = survival(sampleCafe, { salesDrop: 0.6, cashReserves: 12000 });
    expect(s.stressed.operatingProfit.p50).toBeLessThan(0);
    expect(s.runwayMonths!.likely).toBeCloseTo(12000 / -s.stressed.operatingProfit.p50, 0);
    expect(s.runwayMonths!.worst!).toBeLessThanOrEqual(s.runwayMonths!.likely!);
    expect(s.stressed.probabilityLoss).toBeGreaterThan(0.5);
  });

  it("a rent rise lowers profit by about the rise, and raises break-even", () => {
    const a = survival(sampleCafe, {});
    const b = survival(sampleCafe, { extraFixedMonthly: 500 });
    expect(a.stressed.operatingProfit.p50 - b.stressed.operatingProfit.p50).toBeCloseTo(500, -1);
    expect(b.breakEvenRevenueMonthly).toBeGreaterThan(a.breakEvenRevenueMonthly);
  });

  it("losing the sales cushion takes profit to about zero", () => {
    const a = survival(sampleCafe, {});
    const at = survival(sampleCafe, { salesDrop: a.salesCushion });
    expect(Math.abs(at.stressed.operatingProfit.p50)).toBeLessThan(0.08 * a.today.operatingProfit.p50);
  });
});

describe("backtest", () => {
  it("predicts each recorded day and scores the errors", () => {
    const b = backtest(sampleCafe, [
      { day: "2026-12-14", revenueNet: 900, customers: 110 },
      { day: "2026-12-15", revenueNet: 1000, staff: 1 },
      { day: "2026-12-20", revenueNet: 500 },
    ]);
    expect(b.days).toHaveLength(3);
    expect(b.days[0]!.weekday).toBe("mon");
    expect(b.days[1]!.staffingFrom).toBe("actual");
    expect(b.revenue!.days).toBeGreaterThan(0);
    expect(b.readout).toEqual(["not_enough_days"]);
    const d = b.days[0]!;
    expect(d.revenueError).toBeCloseTo((900 - d.predicted!.revenue.p50) / d.predicted!.revenue.p50, 3);
  });

  it("on days that look like the model's own typical days, most fall inside the range", () => {
    const first = backtest(sampleCafe, [{ day: "2026-12-14" }]).days[0]!.predicted!.revenue.p50;
    // Four Mondays, each within 3% of the model's own typical Monday.
    const days = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"].map((day, i) => ({ day, revenueNet: first * (0.97 + 0.02 * i) }));
    const b = backtest(sampleCafe, days);
    expect(b.revenue!.insideRange).toBe(1);
  });
});

describe("uncertainty split", () => {
  it("gives each driver a share and the rest to noise, summing to at most 1", () => {
    const r = simulateCafe(sampleCafe, cut);
    const sum = r.drivers.reduce((a, d) => a + (d.uncertaintyShare ?? 0), 0) + r.uncertainty!.otherShare;
    expect(sum).toBeCloseTo(1, 2);
    expect(r.drivers[0]!.range).toBeDefined();
  });
});
