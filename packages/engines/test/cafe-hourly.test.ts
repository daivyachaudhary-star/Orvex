import { describe, expect, it } from "vitest";
import { cafeHourly } from "../src";
import { sampleCafe, scenarios } from "../fixtures/sample-cafe";

const { simulateCafe, ENGINE_VERSION } = cafeHourly;
const u = (value: number) => ({ value, source: "user_provided" as const });
const RUNS = { runs: 400 };

/** Two open hours on Monday, every assumption fixed, no noise: results can be checked by hand. */
function tinyCafe(overrides: Record<string, unknown> = {}) {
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
      coversPerStaffHour: u(20),
      closedHourRecapture: u(0.5),
      newHourDemandFactor: u(0.5),
      // Off here so the capacity arithmetic stays hand-checkable; the service-quality tests turn it on.
      slowServiceLoss: u(0),
    },
    ...overrides,
  };
}

describe("cafe-hourly: hand-checked arithmetic", () => {
  it("baseline: capacity caps the busy hour", () => {
    const r = simulateCafe(tinyCafe(), { name: "none" }, RUNS);
    // 09: 10 served → 50; 10: 30 demand, 20 capacity → 100. Revenue 150, food 45, labour 20, running 4.
    expect(r.baseline.revenue!.p50).toBe(150);
    expect(r.baseline.coversLostToCapacity!.p50).toBe(10);
    expect(r.baseline.contribution!.p50).toBe(81);
    expect(r.baseline.operatingProfit!.p50).toBe(-19);
    expect(r.verdict).toBe("no_change");
    expect(r.warnings.map((w) => w.code)).toContain("UNDERSTAFFED_HOURS");
  });

  it("adding a second person in the busy hour pays +25", () => {
    const r = simulateCafe(tinyCafe(), { name: "add", changes: [{ kind: "set_staff", days: ["mon"], fromHour: 10, toHour: 11, staff: 2 }] }, RUNS);
    // +10 covers × 5 = +50 revenue, −15 food, −10 labour.
    expect(r.delta.operatingProfit).toMatchObject({ p10: 25, p50: 25, p90: 25, probabilityPositive: 1 });
    expect(r.verdict).toBe("likely_better");
  });

  it("closing the first hour recaptures half its customers into the next hour", () => {
    const r = simulateCafe(tinyCafe(), { name: "close 9", changes: [{ kind: "set_hours", days: ["mon"], open: 10, close: 11 }] }, RUNS);
    // 10:00 demand 30 + 5 recaptured, capped at 20. Revenue 100, food 30, labour 10, running 2 → contribution 58.
    expect(r.scenario.revenue!.p50).toBe(100);
    expect(r.scenario.labourCost!.p50).toBe(10);
    expect(r.scenario.coversLostToClosedHours!.p50).toBe(5);
    expect(r.delta.operatingProfit!.p50).toBe(-23);
    expect(r.verdict).toBe("likely_worse");
  });

  it("a new hour uses the default factor and says so", () => {
    const r = simulateCafe(tinyCafe(), { name: "open 11", changes: [{ kind: "set_hours", days: ["mon"], open: 9, close: 12 }] }, RUNS);
    // 0.5 × 30 = 15 covers, min staff 1 → revenue 75, food 22.5, labour 10, running 2.
    expect(r.delta.operatingProfit!.p50).toBe(40.5);
    expect(r.warnings.map((w) => w.code)).toContain("NEW_HOURS_ESTIMATED");
  });

  it("the owner's own estimate for a new hour replaces the default", () => {
    const r = simulateCafe(
      tinyCafe(),
      { name: "open 11", changes: [{ kind: "set_hours", days: ["mon"], open: 9, close: 12, newHourCovers: u(4) }] },
      RUNS,
    );
    expect(r.delta.operatingProfit!.p50).toBe(2);
    expect(r.warnings.map((w) => w.code)).not.toContain("NEW_HOURS_ESTIMATED");
  });

  it("closing a whole day removes its staff and running costs", () => {
    const r = simulateCafe(tinyCafe(), { name: "closed", changes: [{ kind: "set_hours", days: ["mon"] }] }, RUNS);
    expect(r.scenario.openHours!.p50).toBe(0);
    expect(r.scenario.labourCost!.p50).toBe(0);
    expect(r.scenario.operatingProfit!.p50).toBe(-100);
  });
});

describe("cafe-hourly: sample café", () => {
  it("is deterministic for a seed and changes with the seed", () => {
    const a = simulateCafe(sampleCafe, scenarios.closeWeekdaysAt17, RUNS);
    const b = simulateCafe(sampleCafe, scenarios.closeWeekdaysAt17, RUNS);
    const c = simulateCafe(sampleCafe, scenarios.closeWeekdaysAt17, { ...RUNS, seed: 7 });
    expect(a).toEqual(b);
    expect(c.delta.operatingProfit!.p50).not.toBe(a.delta.operatingProfit!.p50);
  });

  it("returns ordered p10/p50/p90 ranges, all labelled simulated, with engine version", () => {
    const r = simulateCafe(sampleCafe, scenarios.oneStaffWeekdayAfternoons, RUNS);
    expect(r.source).toBe("simulated");
    expect(r.engine).toEqual({ id: "cafe-hourly", version: ENGINE_VERSION, economicModel: "capacity_service" });
    for (const group of [r.baseline, r.scenario, r.delta])
      for (const m of Object.values(group)) {
        expect(m.source).toBe("simulated");
        expect(m.p10).toBeLessThanOrEqual(m.p50);
        expect(m.p50).toBeLessThanOrEqual(m.p90);
      }
    expect(r.baseline.operatingProfit!.p10).toBeLessThan(r.baseline.operatingProfit!.p90);
  });

  it("baseline-only run has zero deltas", () => {
    const r = simulateCafe(sampleCafe, scenarios.baseline, RUNS);
    expect(r.delta.operatingProfit).toMatchObject({ p10: 0, p50: 0, p90: 0 });
    expect(r.verdict).toBe("no_change");
  });

  it("every assumption carries a source, and every default says why", () => {
    const r = simulateCafe(sampleCafe, scenarios.closeWeekdaysAt17, RUNS);
    const keys = r.assumptionsUsed.map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(["avgTicketNet", "staffHourlyCost", "foodCostShare", "coversPerStaffHour", "closedHourRecapture"]));
    for (const a of r.assumptionsUsed) {
      expect(["verified", "user_provided", "default"]).toContain(a.source);
      if (a.source === "default") expect(a.basis).toBeTruthy();
    }
    expect(r.assumptionsUsed.find((a) => a.key === "foodCostShare")!.source).toBe("default");
    expect(r.assumptionsUsed.find((a) => a.key === "avgTicketNet")!.source).toBe("user_provided");
  });

  it("closing early cuts open hours and labour, and loses some covers", () => {
    const r = simulateCafe(sampleCafe, scenarios.closeWeekdaysAt17, RUNS);
    expect(r.delta.openHours!.p50).toBe(-5);
    expect(r.delta.labourCost!.p50).toBeCloseTo(-5 * 2 * 13.5, 5);
    expect(r.scenario.coversLostToClosedHours!.p50).toBeGreaterThan(0);
    expect(r.warnings.map((w) => w.code)).not.toContain("STAFF_CUT_LOOKS_FREE");
  });

  it("a tiny effect is called negligible, not better", () => {
    const r = simulateCafe(sampleCafe, scenarios.sundayUntil17, RUNS);
    expect(r.verdict).toBe("negligible");
  });

  it("a staff cut now costs customers to longer waits, and says that rests on a guess", () => {
    const r = simulateCafe(sampleCafe, scenarios.oneStaffWeekdayAfternoons, RUNS);
    expect(r.delta.labourCost!.p50).toBeCloseTo(-5 * 3 * 13.5, 5);
    expect(r.delta.coversLostToWaits!.p50).toBeGreaterThan(1);
    expect(r.delta.revenue!.p50).toBeLessThan(0);
    const codes = r.warnings.map((w) => w.code);
    expect(codes).toContain("SERVICE_LOSS_ASSUMED");
    expect(codes).not.toContain("STAFF_CUT_LOOKS_FREE");
  });

  it("a staff cut that loses nobody is still flagged as looking too free", () => {
    const input = { ...sampleCafe, assumptions: { slowServiceLoss: { value: 0, source: "user_provided" as const } } };
    const r = simulateCafe(input, scenarios.oneStaffWeekdayAfternoons, RUNS);
    expect(r.warnings.map((w) => w.code)).toContain("STAFF_CUT_LOOKS_FREE");
  });

  it("warnings carry their values as params, so apps can translate them", () => {
    const r = simulateCafe(sampleCafe, scenarios.oneStaffWeekdayAfternoons, RUNS);
    for (const w of r.warnings.filter((x) => ["UNDERSTAFFED_HOURS", "BELOW_MIN_STAFF", "OPEN_WITHOUT_STAFF"].includes(x.code))) {
      expect(w.params?.count).toBeGreaterThan(0);
      expect(w.params?.slots?.[0]).toMatchObject({ day: expect.any(String), hour: expect.any(Number) });
    }
    const d = r.warnings.find((x) => x.code === "DEFAULTS_DOMINATE");
    if (d) expect(d.params).toMatchObject({ count: expect.any(Number), total: expect.any(Number) });
  });

  it("drivers are sorted by swing and name real assumptions", () => {
    const r = simulateCafe(sampleCafe, scenarios.sundayUntil17, RUNS);
    expect(r.drivers.length).toBeGreaterThan(0);
    for (let i = 1; i < r.drivers.length; i++) expect(r.drivers[i - 1]!.swing).toBeGreaterThanOrEqual(r.drivers[i]!.swing);
    expect(r.drivers.map((d) => d.key)).toContain("newHourDemandFactor");
  });

  it("hourly view covers every open hour and is labelled as most-likely, not a percentile", () => {
    const r = simulateCafe(sampleCafe, scenarios.baseline, RUNS);
    expect(r.detail.hourlyAtMostLikely.basis).toBe("most_likely_assumptions");
    expect(r.detail.hourlyAtMostLikely.baseline.filter((h) => h.open)).toHaveLength(11 * 5 + 8 + 6);
  });

  it("input digest changes when an input changes", () => {
    const a = simulateCafe(sampleCafe, scenarios.baseline, RUNS);
    const b = simulateCafe({ ...sampleCafe, staffHourlyCost: u(14) }, scenarios.baseline, RUNS);
    expect(a.inputDigest).not.toBe(b.inputDigest);
  });
});

describe("cafe-hourly: input validation", () => {
  it("rejects an open day with no demand curve", () => {
    const bad = { ...sampleCafe, demand: sampleCafe.demand.slice(0, 2) };
    expect(() => simulateCafe(bad, scenarios.baseline)).toThrow(/sun is open but has no demand curve/);
  });
  it("rejects a day listed in two opening blocks", () => {
    const bad = tinyCafe({ openingHours: { ...u(0), value: [{ days: ["mon"], open: 9, close: 10 }, { days: ["mon"], open: 12, close: 13 }] } });
    expect(() => simulateCafe(bad, { name: "x" })).toThrow(/more than one opening block/);
  });
  it("rejects half-specified hours in a scenario", () => {
    expect(() => simulateCafe(tinyCafe(), { name: "x", changes: [{ kind: "set_hours", days: ["mon"], open: 9 }] })).toThrow(/both open and close/);
  });
  it("rejects a simulated value used as an input", () => {
    expect(() => simulateCafe(tinyCafe({ avgTicketNet: { value: 5, source: "simulated" } }), { name: "x" })).toThrow();
  });
  it("rejects too few runs", () => {
    expect(() => simulateCafe(tinyCafe(), { name: "x" }, { runs: 10 })).toThrow(/runs/);
  });
});

describe("cafe-hourly: service quality (v0.5.0)", () => {
  const { longWaitShare } = cafeHourly;

  it("give-up share matches the M/M/c+M (Erlang-A) queue, checked against an independent calculation", () => {
    // One person serving 20 an hour, patience 5 min on average (leaving rate 12 an hour).
    expect(longWaitShare(10, 1, 20, 5 / 60)).toBeCloseTo(0.177048, 5);
    expect(longWaitShare(10, 2, 20, 5 / 60)).toBeCloseTo(0.024161, 5);
    expect(longWaitShare(21, 1, 20, 5 / 60)).toBeCloseTo(0.341366, 5);
    expect(longWaitShare(0, 1, 20, 5 / 60)).toBe(0);
    expect(longWaitShare(5, 0, 20, 5 / 60)).toBe(1);
  });

  it("has no cliff at full capacity and grows steadily with the queue", () => {
    // v0.4.0 jumped to 1 (everyone waits too long) as soon as customers reached what staff can serve.
    expect(longWaitShare(20.1, 1, 20, 5 / 60) - longWaitShare(19.9, 1, 20, 5 / 60)).toBeLessThan(0.01);
    let last = 0;
    for (const d of [5, 10, 15, 18, 20, 22, 25, 30, 40]) {
      const share = longWaitShare(d, 1, 20, 5 / 60);
      expect(share).toBeGreaterThan(last);
      expect(share).toBeLessThan(1);
      last = share;
    }
    // A second person always cuts the share.
    for (const d of [10, 20, 30]) expect(longWaitShare(d, 2, 20, 5 / 60)).toBeLessThan(longWaitShare(d, 1, 20, 5 / 60));
  });

  it("today's customers already include today's waits: no change, no loss", () => {
    const base = tinyCafe();
    const input = { ...base, assumptions: { ...base.assumptions, slowServiceLoss: u(0.5), waitPatienceMinutes: u(5) } };
    const r = simulateCafe(input, { name: "none" }, RUNS);
    expect(r.baseline.revenue!.p50).toBe(150);
    expect(r.baseline.coversLostToWaits!.p50).toBe(0);
  });

  it("a second person wins back the customers today's waits cost, hand-checked", () => {
    const base = tinyCafe();
    const input = { ...base, assumptions: { ...base.assumptions, slowServiceLoss: u(0.5), waitPatienceMinutes: u(5) } };
    const r = simulateCafe(input, { name: "add", changes: [{ kind: "set_staff", days: ["mon"], fromHour: 9, toHour: 10, staff: 2 }] }, RUNS);
    // 09: 10 customers. One person: 17.7048% give up; two: 2.4161% (Erlang-A above). Won back: 10 × (that difference) × 0.5.
    const wonBack = 10 * (0.177048 - 0.024161) * 0.5;
    // Margin per customer €5 × 0.7 = €3.50, extra person €10.
    expect(r.delta.operatingProfit!.p50).toBeCloseTo(wonBack * 3.5 - 10, 1);
  });

  /** One open hour with `covers` customers, two people on today, no randomness, default service guesses at their middle. */
  function oneHour(covers: number) {
    const c = new Array(24).fill(0);
    c[12] = covers;
    return {
      business: { name: "One hour", currency: "EUR" },
      openingHours: { ...u(0), value: [{ days: ["mon"], open: 12, close: 13 }] },
      demand: [{ days: ["mon"], coversByHour: c, source: "verified" }],
      staffing: { ...u(0), value: [{ days: ["mon"], fromHour: 12, toHour: 13, staff: 2 }] },
      avgTicketNet: u(6.5),
      foodCostShare: u(0.3),
      staffHourlyCost: u(14),
      fixedCostsWeekly: u(0),
      runningCostPerOpenHour: u(0),
      assumptions: { demandLevel: u(1), hourlyNoiseCv: u(0), coversPerStaffHour: u(20), waitPatienceMinutes: u(5), slowServiceLoss: u(0.35) },
    };
  }
  const toOne = { name: "one person", changes: [{ kind: "set_staff" as const, days: ["mon" as const], fromHour: 12, toHour: 13, staff: 1 }] };

  it("cutting to one person wins in a quiet hour", () => {
    expect(simulateCafe(oneHour(5), toOne, RUNS).delta.operatingProfit!.p50).toBeGreaterThan(0);
  });

  it("cutting to one person costs customers in a busy hour, and loses money once the hour is over capacity", () => {
    // 18 an hour is within one person's 20: v0.2.0 called this cut free (+€14). Longer waits now cost
    // customers, but fewer than v0.3–0.4 said (it had nearly everyone waiting too long at 90% busy).
    const busy = simulateCafe(oneHour(18), toOne, RUNS);
    expect(busy.delta.coversLostToCapacity!.p50).toBeGreaterThanOrEqual(1);
    expect(busy.delta.operatingProfit!.p50).toBeLessThan(14);
    expect(simulateCafe(oneHour(24), toOne, RUNS).delta.operatingProfit!.p50).toBeLessThan(0);
  });

  it("the service assumptions are listed as defaults with their basis when the owner gave none", () => {
    const r = simulateCafe(sampleCafe, scenarios.oneStaffWeekdayAfternoons, RUNS);
    for (const key of ["waitPatienceMinutes", "slowServiceLoss"]) {
      const a = r.assumptionsUsed.find((x) => x.key === key)!;
      expect(a.source).toBe("default");
      // Neither may pass for a café measurement: patience is a guess, the loss range comes from other shops.
      expect(a.basis).toMatch(key === "waitPatienceMinutes" ? /^Guess/ : /Lu et al\. 2013.*Allon et al\. 2011.*not cafés; the middle is a guess/);
    }
    expect(r.drivers.map((d) => d.key)).toContain("slowServiceLoss");
  });

  it("the default loss range is tied to the studies it cites", () => {
    // Share lost after waiting w minutes, at the middle patience, for a given loss share.
    const { slowServiceLoss, waitPatienceMinutes } = cafeHourly.DEFAULTS;
    const lost = (w: number, share: number) => share * (1 - Math.exp(-w / waitPatienceMinutes.value.mode));
    // Lu et al. 2013, deli counter: [people in line, share of buyers lost]; 1.31 minutes each, 2 staff.
    const seen = [[5, 0], [10, 0.04], [15, 0.136]] as const;
    const at = (people: number) => lost((people * 1.31) / 2, 1);
    const fitted = seen.reduce((t, [n, y]) => t + y * at(n), 0) / seen.reduce((t, [n]) => t + at(n) ** 2, 0);
    expect(slowServiceLoss.value.low).toBeCloseTo(fitted, 2);
    // Drive-through rule: 1% of sales per 7 seconds, as the slope at no wait. The range must reach past it.
    expect(slowServiceLoss.value.high).toBeGreaterThan(0.01 * (60 / 7) * waitPatienceMinutes.value.mode);
  });

  it("rejects a loss share outside 0–1", () => {
    expect(() => simulateCafe({ ...sampleCafe, assumptions: { slowServiceLoss: { value: 1.5, source: "user_provided" } } }, scenarios.baseline, RUNS)).toThrow();
  });
});
