import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { runScenario } from "../src/lib/simulate/run";
import { recordDecision, saveCheckIn, todayIn } from "../src/lib/decisions/record";
import { compareOutcome, perWeek, weeksBetween, addDays } from "../src/lib/decisions/compare";
import type { Decision } from "../src/lib/decisions/types";
import type { ScenarioDraft } from "../src/lib/simulate/scenario";
import { describeChange } from "../src/lib/simulate/describe";
import { en } from "../src/i18n/en";
import { et } from "../src/i18n/et";
import { ru } from "../src/i18n/ru";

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

const TODAY = "2026-12-11";
const staffCut: ScenarioDraft = { kind: "staffing", changes: [{ kind: "set_staff", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, staff: 1 }] };
const closeSunday: ScenarioDraft = { kind: "hours", changes: [{ kind: "set_hours", days: ["sat"], closed: true, open: 9, close: 17 }] };

async function bizId() {
  return (await memoryStore.getMyBusiness())!.id;
}

async function record(draft = staffCut, startsOn = TODAY, checkInDays = 30): Promise<Decision> {
  const r = await recordDecision(memoryStore, draft, "One fewer after 14:00", { title: "One fewer after 14:00", note: "Quiet afternoons", startsOn, checkInDays }, TODAY);
  if (!r.ok) throw new Error(r.error);
  return (await memoryStore.getDecision(await bizId(), r.id))!;
}

beforeEach(async () => {
  resetMemoryStore();
  await completeCafeOnboarding(memoryStore, answers, TODAY);
});

describe("recording a decision", () => {
  it("pins the server's own run of the scenario, the engine version and the fact versions", async () => {
    const d = await record();
    const run = await runScenario(memoryStore, staffCut, "One fewer after 14:00");
    if (!run.ok) throw new Error(run.error);
    expect(d.status).toBe("decided");
    expect(d.checkInOn).toBe("2027-01-10");
    expect(d.prediction.metrics.operatingProfit!.delta.p50).toBe(run.result.delta.operatingProfit!.p50);
    expect(d.prediction.metrics.labourCost!.scenario).toEqual({
      p10: run.result.scenario.labourCost!.p10,
      p50: run.result.scenario.labourCost!.p50,
      p90: run.result.scenario.labourCost!.p90,
    });
    expect(d.engine).toMatchObject({ id: "cafe-hourly", version: run.result.engine.version, inputDigest: run.result.inputDigest });
    expect(d.assumptions.length).toBeGreaterThan(5);
    expect(d.assumptions.every((a) => ["verified", "user_provided", "default"].includes(a.source))).toBe(true);
    const facts = await memoryStore.currentFacts(await bizId());
    expect(d.factsUsed.map((f) => f.id).sort()).toEqual(facts.map((f) => f.id).sort());
  });

  it("keeps the prediction when the profile changes later", async () => {
    const d = await record();
    await memoryStore.recordFacts(await bizId(), [{ key: "staff_hourly_cost", value: 25, unit: "EUR/staff-hour", source: "user_provided" }]);
    const again = (await memoryStore.getDecision(await bizId(), d.id))!;
    expect(again.prediction).toEqual(d.prediction);
    const fresh = await runScenario(memoryStore, staffCut, "x");
    if (!fresh.ok) throw new Error(fresh.error);
    expect(fresh.result.scenario.labourCost!.p50).not.toBe(d.prediction.metrics.labourCost!.scenario.p50);
  });

  it("refuses an empty title, a bad date or an invalid change", async () => {
    const base = { title: "x", startsOn: TODAY, checkInDays: 30 };
    expect(await recordDecision(memoryStore, staffCut, "x", { ...base, title: "  " }, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await recordDecision(memoryStore, staffCut, "x", { ...base, startsOn: "2029-01-01" }, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await recordDecision(memoryStore, staffCut, "x", { ...base, startsOn: "11.12.2026" }, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await recordDecision(memoryStore, { kind: "staffing", changes: [] }, "x", base, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await memoryStore.listDecisions(await bizId())).toHaveLength(0);
  });

  it("lists newest first", async () => {
    await record(staffCut);
    await record(closeSunday);
    const list = await memoryStore.listDecisions(await bizId());
    expect(list.map((d) => d.kind)).toEqual(["hours", "staffing"]);
  });
});

describe("check-in", () => {
  it("needs a full week since the start", async () => {
    const d = await record(staffCut, "2026-12-08");
    expect(await saveCheckIn(memoryStore, d.id, { periodEnd: TODAY, entered: "week", revenueIncludesVat: false, actual: { revenue: 4000 } }, TODAY)).toEqual({ ok: false, error: "too_early" });
  });

  it("refuses an end date in the future, before the start, or no numbers", async () => {
    const d = await record(staffCut, "2026-11-01");
    const ok = { periodEnd: "2026-12-01", entered: "week" as const, revenueIncludesVat: false, actual: { revenue: 4000 } };
    expect(await saveCheckIn(memoryStore, d.id, { ...ok, periodEnd: "2026-12-20" }, TODAY)).toMatchObject({ ok: false, error: "invalid" });
    expect(await saveCheckIn(memoryStore, d.id, { ...ok, periodEnd: "2026-10-20" }, TODAY)).toMatchObject({ ok: false, error: "invalid" });
    expect(await saveCheckIn(memoryStore, d.id, { ...ok, actual: {} }, TODAY)).toMatchObject({ ok: false, error: "invalid" });
    expect(await saveCheckIn(memoryStore, "nope", ok, TODAY)).toMatchObject({ ok: false, error: "not_found" });
  });

  it("stores actuals per week as user_provided facts and on the decision", async () => {
    const d = await record(staffCut, "2026-11-01");
    // 5 weeks, totals for the whole period, revenue incl. 24% VAT
    const res = await saveCheckIn(
      memoryStore,
      d.id,
      { periodEnd: "2026-12-06", entered: "period", revenueIncludesVat: true, actual: { revenue: 5 * 1240 * 4, labourCost: 5 * 1500, coversServed: undefined } },
      TODAY,
    );
    expect(res).toEqual({ ok: true });
    const after = (await memoryStore.getDecision(await bizId(), d.id))!;
    expect(after.outcome).toMatchObject({ periodStart: "2026-11-01", periodEnd: "2026-12-06", weeks: 5, actual: { revenue: 4000, labourCost: 1500 } });
    expect(after.outcome!.factIds).toHaveLength(2);
    const facts = await memoryStore.currentFacts(await bizId());
    const rev = facts.find((f) => f.key === "actual.revenue_weekly_net")!;
    expect(rev).toMatchObject({ value: 4000, source: "user_provided", asOf: "2026-12-06" });
    expect(after.prediction).toEqual(d.prediction);
  });

  it("lets the owner correct a check-in; the old numbers stay in fact history", async () => {
    const d = await record(staffCut, "2026-11-01");
    const form = { periodEnd: "2026-12-06", entered: "week" as const, revenueIncludesVat: false, actual: { revenue: 4000 } };
    await saveCheckIn(memoryStore, d.id, form, TODAY);
    await saveCheckIn(memoryStore, d.id, { ...form, actual: { revenue: 4100 } }, TODAY);
    const after = (await memoryStore.getDecision(await bizId(), d.id))!;
    expect(after.outcome!.actual.revenue).toBe(4100);
    const rev = (await memoryStore.currentFacts(await bizId())).find((f) => f.key === "actual.revenue_weekly_net")!;
    expect(rev.version).toBe(2);
  });
});

/** A hand-made decision so each explanation can be tested on its own. */
function fake(over: Partial<Decision> = {}): Decision {
  const band = (p10: number, p50: number, p90: number) => ({ p10, p50, p90 });
  return {
    id: "d1",
    title: "t",
    description: null,
    status: "decided",
    decidedOn: "2026-11-01",
    kind: "staffing",
    startsOn: "2026-11-01",
    checkInOn: "2026-12-01",
    scenario: { draft: staffCut, name: "x" },
    prediction: {
      verdict: "likely_better",
      headline: "operatingProfit",
      drivers: [
        { key: "demandLevel", swing: 300 },
        { key: "coversPerStaffHour", swing: 200 },
      ],
      metrics: {
        revenue: { baseline: band(4200, 4600, 5000), scenario: band(4000, 4400, 4800), delta: { ...band(-300, -200, -100), probabilityPositive: 0 } },
        labourCost: { baseline: band(1800, 1800, 1800), scenario: band(1500, 1500, 1500), delta: { ...band(-300, -300, -300), probabilityPositive: 0 } },
        coversServed: { baseline: band(560, 610, 660), scenario: band(530, 580, 630), delta: { ...band(-40, -30, -20), probabilityPositive: 0 } },
        staffHours: { baseline: band(120, 120, 120), scenario: band(100, 100, 100), delta: { ...band(-20, -20, -20), probabilityPositive: 0 } },
      },
    },
    assumptions: [
      { key: "demandLevel", label: "", value: { low: 0.85, mode: 1, high: 1.15 }, unit: "x", source: "default", basis: "b" },
      { key: "avgTicketNet", label: "", value: 7.6, unit: "EUR", source: "user_provided" },
      { key: "staffHourlyCost", label: "", value: 15, unit: "EUR/h", source: "user_provided" },
      { key: "coversPerStaffHour", label: "", value: { low: 15, mode: 20, high: 25 }, unit: "", source: "default", basis: "b" },
    ],
    engine: { id: "cafe-hourly", version: "0.1.0", economicModel: "capacity_service", seed: 1, runs: 2000, inputDigest: "abc" },
    factsUsed: [],
    outcome: null,
    outcomeRecordedAt: null,
    createdAt: "2026-11-01T00:00:00Z",
    ...over,
  };
}

describe("predicted vs actual", () => {
  it("says inside / below / above against the p10–p90 range", () => {
    const c = compareOutcome(fake(), { actual: { revenue: 4500, labourCost: 1400, coversServed: 700 } });
    expect(c.checks.map((x) => [x.metric, x.position])).toEqual([
      ["revenue", "inside"],
      ["labourCost", "below"],
      ["coversServed", "above"],
    ]);
    expect(c.inside).toBe(1);
    expect(c.checks[0]!.gap).toBe(100);
  });

  it("finds nothing to explain when everything is inside", () => {
    expect(compareOutcome(fake(), { actual: { revenue: 4400, labourCost: 1500 } }).explanations).toEqual([]);
  });

  it("blames demand when customers are low and spend per customer is as assumed", () => {
    const c = compareOutcome(fake(), { actual: { revenue: 3420, coversServed: 450 } }); // 7.60 each
    expect(c.explanations[0]).toMatchObject({ code: "demand", direction: "lower", assumption: "demandLevel", source: "default", values: { actual: 450, p50: 580 } });
    expect(c.explanations.map((e) => e.code)).toContain("capacity");
    expect(c.explanations.map((e) => e.code)).not.toContain("ticket");
  });

  it("blames spend per customer when customers are as expected", () => {
    const c = compareOutcome(fake(), { actual: { revenue: 3480, coversServed: 580 } }); // 6.00 each
    expect(c.explanations[0]).toMatchObject({ code: "ticket", direction: "lower", assumption: "avgTicketNet", values: { implied: 6, assumed: 7.6 } });
    expect(c.explanations.map((e) => e.code)).not.toContain("demand");
  });

  it("asks for customers when only revenue is off and it can't tell which half moved", () => {
    const c = compareOutcome(fake(), { actual: { revenue: 3000 } });
    const codes = c.explanations.map((e) => e.code);
    expect(codes).toEqual(expect.arrayContaining(["demand", "ticket", "needCustomers"]));
    expect(codes.at(-1)).toBe("needCustomers");
    // our guess (default) before the owner's number
    expect(codes.indexOf("demand")).toBeLessThan(codes.indexOf("ticket"));
  });

  it("separates a different schedule from a different hourly cost", () => {
    const schedule = compareOutcome(fake(), { actual: { labourCost: 1800, staffHours: 120 } });
    expect(schedule.explanations.map((e) => e.code)).toEqual(["schedule"]);
    expect(schedule.explanations[0]).toMatchObject({ direction: "higher", values: { actual: 120, planned: 100 } });
    const wage = compareOutcome(fake(), { actual: { labourCost: 1800, staffHours: 100 } });
    expect(wage.explanations[0]).toMatchObject({ code: "wage", direction: "higher", values: { implied: 18, assumed: 15 } });
    const unknown = compareOutcome(fake(), { actual: { labourCost: 1800 } });
    expect(unknown.explanations.map((e) => e.code)).toEqual(expect.arrayContaining(["schedule", "wage", "needStaffHours"]));
  });

  it("points at recapture for a closing-hours decision", () => {
    const d = fake({ kind: "hours", scenario: { draft: closeSunday, name: "x" } });
    const c = compareOutcome(d, { actual: { coversServed: 400 } });
    expect(c.explanations.map((e) => e.code)).toEqual(["demand", "recapture"]);
  });

  it("notices when the result looks like no change happened", () => {
    const c = compareOutcome(fake(), { actual: { labourCost: 1790 } });
    expect(c.checks[0]).toMatchObject({ position: "above", closerToToday: true });
  });
});

describe("helpers", () => {
  it("turns period totals and VAT-inclusive revenue into weekly net numbers", () => {
    expect(perWeek({ revenue: 12400, labourCost: 3000 }, { weeks: 2, entered: "period", revenueIncludesVat: true, vatRate: 0.24 })).toEqual({ revenue: 5000, labourCost: 1500 });
    expect(perWeek({ revenue: 5000 }, { weeks: 2, entered: "week", revenueIncludesVat: false, vatRate: 0.24 })).toEqual({ revenue: 5000 });
  });
  it("counts weeks and days", () => {
    expect(weeksBetween("2026-11-01", "2026-12-06")).toBe(5);
    expect(addDays("2026-12-11", 30)).toBe("2027-01-10");
    expect(todayIn("Europe/Tallinn", new Date("2026-12-11T23:30:00Z"))).toBe("2026-12-12");
    expect(todayIn("Not/AZone", new Date("2026-12-11T23:30:00Z"))).toBe("2026-12-11");
  });
  it("describes changes in every language", () => {
    for (const t of [en, et, ru]) {
      expect(describeChange(t, staffCut.changes[0]!)).toMatch(/14:00–18:00/);
      expect(describeChange(t, closeSunday.changes[0]!)).not.toMatch(/\{/);
    }
    expect(describeChange(en, staffCut.changes[0]!)).toBe("Mon–Fri, 14:00–18:00: 1 on shift");
  });
});

describe("numbers the model treats as exact", () => {
  it("allows ±5% around a prediction with no spread, such as staff cost from a fixed rota", () => {
    const c = compareOutcome(fake(), { actual: { labourCost: 1560, staffHours: 103 } });
    expect(c.checks.map((x) => [x.metric, x.position, x.exact])).toEqual([
      ["labourCost", "inside", true],
      ["staffHours", "inside", true],
    ]);
    expect(compareOutcome(fake(), { actual: { labourCost: 1400 } }).checks[0]!.position).toBe("below");
  });
});

describe("only gaps get explanations", () => {
  it("does not blame hourly cost when staff cost landed inside the range", () => {
    const c = compareOutcome(fake(), { actual: { labourCost: 1490, staffHours: 105 } }); // 14.19 an hour, but total inside
    expect(c.explanations).toEqual([]);
  });
});
