import { describe, expect, it } from "vitest";
import { cafeHourly } from "../src";
import { sampleCafe } from "../fixtures/sample-cafe";

const { simulateCafe } = cafeHourly;
const u = (value: number) => ({ value, source: "user_provided" as const });
const RUNS = { runs: 400 };

/** Two open hours on Monday, one person (the owner) on shift, every assumption fixed. */
function tinyCafe(assumptions: Record<string, unknown> = {}, staff = 1) {
  const covers = new Array(24).fill(0);
  covers[9] = 10;
  covers[10] = 15;
  return {
    business: { name: "Tiny", currency: "EUR" },
    openingHours: { ...u(0), value: [{ days: ["mon"], open: 9, close: 11 }] },
    demand: [{ days: ["mon"], coversByHour: covers, source: "verified" }],
    staffing: { ...u(0), value: [{ days: ["mon"], fromHour: 9, toHour: 11, staff }] },
    avgTicketNet: u(5),
    foodCostShare: u(0.3),
    staffHourlyCost: u(10),
    fixedCostsWeekly: u(100),
    runningCostPerOpenHour: u(2),
    assumptions: { demandLevel: u(1), hourlyNoiseCv: u(0), coversPerStaffHour: u(20), slowServiceLoss: u(0), ...assumptions },
  };
}
const hire = { kind: "owner_off", days: ["mon"], fromHour: 9, toHour: 11, cover: "hire" } as const;

describe("cafe-hourly 0.4.0: owner's own time", () => {
  it("hiring cover keeps sales and adds one paid staff hour per hour", () => {
    const r = simulateCafe(tinyCafe({ ownerHourValue: u(25) }), { name: "hire", changes: [hire] }, RUNS);
    expect(r.delta.revenue!.p50).toBe(0);
    expect(r.delta.labourCost!.p50).toBe(20);
    expect(r.delta.operatingProfit!.p50).toBe(-20);
    expect(r.delta.ownerHoursFreed!.p50).toBe(2);
    expect(r.delta.ownerTimeValue!.p50).toBe(50);
    expect(r.delta.profitWithOwnerTime!.p50).toBe(30);
    expect(r.detail.owner).toMatchObject({ hoursFreed: 2, cover: "hire", cashChangeLikely: -20, breakEvenHourValue: 10, hourValueSource: "user_provided" });
    expect(r.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["OWNER_TIME_TRADE", "OWNER_HIRE_NOT_COUNTED"]));
    expect(r.warnings.map((w) => w.code)).not.toContain("OWNER_VALUE_ASSUMED");
    // Cash is what the verdict is about: hiring always costs cash.
    expect(r.verdict).toBe("likely_worse");
  });

  it("without the owner's own number, an hour is valued at half to double a staff hour, labelled as a guess", () => {
    const r = simulateCafe(tinyCafe(), { name: "hire", changes: [hire] }, RUNS);
    const a = r.assumptionsUsed.find((x) => x.key === "ownerHourValue")!;
    expect(a).toMatchObject({ source: "default", value: { low: 5, mode: 10, high: 20 } });
    expect(r.warnings.map((w) => w.code)).toContain("OWNER_VALUE_ASSUMED");
    expect(r.delta.ownerTimeValue!.p10).toBeGreaterThanOrEqual(10);
    expect(r.delta.ownerTimeValue!.p90).toBeLessThanOrEqual(40);
  });

  it("leaving with nobody to cover costs no wage but loses the hour's sales", () => {
    const r = simulateCafe(tinyCafe(), { name: "alone", changes: [{ ...hire, cover: "none" }] }, RUNS);
    expect(r.delta.labourCost!.p50).toBe(0);
    // 25 customers × 5 = 125 revenue, 37.5 food lost; still open, so running cost stays.
    expect(r.delta.operatingProfit!.p50).toBe(-87.5);
    expect(r.warnings.map((w) => w.code)).toContain("BELOW_MIN_STAFF");
  });

  it("with two on shift, leaving alone keeps the café open with one person", () => {
    const r = simulateCafe(tinyCafe({}, 2), { name: "alone", changes: [{ ...hire, cover: "none" }] }, RUNS);
    expect(r.delta.labourCost!.p50).toBe(0);
    expect(r.delta.revenue!.p50).toBe(0); // 15 customers an hour fit one person's 20
    expect(r.detail.owner!.breakEvenHourValue).toBe(0);
  });

  it("closed hours are skipped, and do not count as hours back", () => {
    const r = simulateCafe(tinyCafe({ ownerHourValue: u(25) }), { name: "hire", changes: [{ ...hire, fromHour: 8, toHour: 14 }] }, RUNS);
    expect(r.delta.ownerHoursFreed!.p50).toBe(2);
    expect(r.delta.labourCost!.p50).toBe(20);
  });

  it("other scenarios are untouched: no owner metrics, no owner assumption", () => {
    const r = simulateCafe(tinyCafe(), { name: "staff", changes: [{ kind: "set_staff", days: ["mon"], fromHour: 10, toHour: 11, staff: 2 }] }, RUNS);
    expect(r.delta.ownerHoursFreed!.p50).toBe(0);
    expect(r.assumptionsUsed.some((a) => a.key === "ownerHourValue")).toBe(false);
    expect(r.detail.owner).toBeUndefined();
  });

  it("sample café: weekday afternoons covered by a hire", () => {
    const r = simulateCafe(sampleCafe, { name: "hire pm", changes: [{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }] }, RUNS);
    expect(r.delta.ownerHoursFreed!.p50).toBeGreaterThan(0);
    expect(r.delta.operatingProfit!.p50).toBeLessThan(0);
    expect(r.delta.revenue!.p50).toBe(0);
  });
});
