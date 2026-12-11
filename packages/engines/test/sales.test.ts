import { describe, expect, it } from "vitest";
import { sales } from "../src";
const { analyzeSales, weekdayOf, addDays, sampleCafeSales } = sales;
type E = sales.SalesEntry;

const BUN: sales.SalesProduct = { id: "bun", name: "Bun", unitPrice: 3, madeAhead: true };
const LATTE: sales.SalesProduct = { id: "latte", name: "Latte", unitPrice: null, madeAhead: false };

/** n weeks of Mon..Sun entries ending the day before `until` (a Monday). */
function weeks(n: number, until: string, f: (wd: number, week: number) => Omit<E, "day">[]): E[] {
  const out: E[] = [];
  for (let i = n * 7; i >= 1; i--) {
    const day = addDays(until, -i);
    out.push(...f(weekdayOf(day), Math.floor((n * 7 - i) / 7)).map((e) => ({ ...e, day })));
  }
  return out;
}

describe("dates", () => {
  it("numbers weekdays from Monday", () => {
    expect(weekdayOf("2026-12-14")).toBe(0); // Monday
    expect(weekdayOf("2026-12-13")).toBe(6); // Sunday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(() => weekdayOf("14.12.2026")).toThrow();
  });
});

describe("analyzeSales", () => {
  const MON = "2026-12-14";

  it("holds suggestions back until there are enough days, and says how many are missing", () => {
    const entries = weeks(1, MON, () => [{ productId: "bun", sold: 10, unsold: 2 }]);
    const r = analyzeSales([BUN], entries, { forDay: MON });
    expect(r.daysRecorded).toBe(7);
    expect(r.daysUntilSuggestions).toBe(7);
    expect(r.suggestions).toEqual([{ productId: "bun", name: "Bun", status: "not_enough_data", have: 1, need: 3 }]);
  });

  it("finds the best weekday and the top product", () => {
    const entries = weeks(3, MON, (wd) => [
      { productId: "bun", sold: wd === 5 ? 30 : 10, unsold: 2 },
      { productId: "latte", sold: 40, unsold: null },
    ]);
    const r = analyzeSales([BUN, LATTE], entries, { forDay: MON });
    expect(r.bestWeekday).toBe(5); // Saturday
    expect(r.weekdays[5]!.avgUnits).toBe(70);
    expect(r.products[0]!.productId).toBe("latte");
    expect(r.products[0]!.wasteRate).toBeNull(); // made to order: no waste
    expect(r.totals.revenueComplete).toBe(false);
    expect(r.weekdays[0]!.avgRevenue).toBe(30); // priced products only
  });

  it("computes sell-through and waste from what was made", () => {
    const entries = weeks(2, MON, () => [{ productId: "bun", sold: 15, unsold: 5 }]);
    const r = analyzeSales([BUN], entries, { forDay: MON });
    const bun = r.products[0]!;
    expect(bun.sellThrough).toBe(0.75);
    expect(bun.wasteRate).toBe(0.25);
    expect(bun.totalUnsold).toBe(70);
    expect(r.totals.wasteRate).toBe(0.25);
  });

  it("suggests a range from the same weekday and shows what they usually make", () => {
    const mondays = [12, 14, 16, 18];
    const entries = weeks(4, MON, (wd, w) => [{ productId: "bun", sold: wd === 0 ? mondays[w]! : 20, unsold: wd === 0 ? 30 - mondays[w]! : 0 }]);
    const r = analyzeSales([BUN], entries, { forDay: MON });
    const s = r.suggestions[0]!;
    expect(s.status).toBe("estimate");
    if (s.status !== "estimate") return;
    expect(s.low).toBe(15); // median 15
    expect(s.high).toBe(17); // 80th percentile 16.4 rounded up
    expect(s.usuallyMade).toBe(30);
    expect(s.usuallyLeft).toBe(15);
    expect(s.oftenSoldOut).toBe(false);
    expect(s.source).toBe("estimate");
  });

  it("flags products that usually sell out, because real demand is hidden", () => {
    const entries = weeks(3, MON, () => [{ productId: "bun", sold: 20, unsold: 0 }]);
    const s = analyzeSales([BUN], entries, { forDay: MON }).suggestions[0]!;
    expect(s.status === "estimate" && s.oftenSoldOut).toBe(true);
  });

  it("uses only the last few same weekdays and ignores days on or after the target", () => {
    const entries = weeks(8, MON, (wd, w) => [{ productId: "bun", sold: w < 2 ? 100 : 10, unsold: 0 }]);
    entries.push({ day: MON, productId: "bun", sold: 999, unsold: 0 });
    const s = analyzeSales([BUN], entries, { forDay: MON, lookbackWeeks: 6 }).suggestions[0]!;
    expect(s.status === "estimate" && s.high).toBe(10);
  });

  it("lets a later entry for the same product and day replace an earlier one", () => {
    const entries: E[] = [
      { day: "2026-12-01", productId: "bun", sold: 5, unsold: 1 },
      { day: "2026-12-01", productId: "bun", sold: 8, unsold: 0 },
    ];
    expect(analyzeSales([BUN], entries, { forDay: MON }).totals.sold).toBe(8);
  });

  it("rejects negative counts and bad days", () => {
    expect(() => analyzeSales([BUN], [{ day: "2026-12-01", productId: "bun", sold: -1, unsold: 0 }], { forDay: MON })).toThrow();
    expect(() => analyzeSales([BUN], [{ day: "2026-13-01", productId: "bun", sold: 1, unsold: 0 }], { forDay: MON })).toThrow();
  });

  it("is deterministic", () => {
    const { products, entries } = sampleCafeSales(MON);
    expect(analyzeSales(products, entries, { forDay: MON })).toEqual(analyzeSales(products, [...entries].reverse(), { forDay: MON }));
  });

  it("sample data gives a sensible picture: Saturday best, latte top, suggestions below what is made", () => {
    const { products, entries } = sampleCafeSales(MON, 5);
    const r = analyzeSales(products, entries, { forDay: MON });
    expect(r.daysRecorded).toBe(35);
    expect(r.bestWeekday).toBe(5);
    expect(r.products[0]!.name).toBe("Latte");
    const sandwich = r.suggestions.find((s) => s.productId === "sample-sandwich")!;
    expect(sandwich.status).toBe("estimate");
    if (sandwich.status === "estimate") expect(sandwich.high).toBeLessThan(sandwich.usuallyMade!);
  });
});
