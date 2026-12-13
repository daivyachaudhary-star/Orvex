import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { loadSimulationSetup, runScenario } from "../src/lib/simulate/run";
import { draftProblems, presetsFor, type DayToday } from "../src/lib/simulate/scenario";
import { KNOWN_WARNINGS } from "../src/lib/simulate/warnings";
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

beforeEach(async () => {
  resetMemoryStore();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
});

async function today(): Promise<DayToday[]> {
  const s = await loadSimulationSetup(memoryStore);
  if (!s.ok) throw new Error(s.error);
  return s.today;
}

describe("simulation setup", () => {
  it("reads today's week from the profile", async () => {
    const t = await today();
    expect(t.find((d) => d.day === "mon")).toEqual({ day: "mon", closed: false, open: 8, close: 18, staff: 2 });
    expect(t.find((d) => d.day === "sun")).toEqual({ day: "sun", closed: true });
  });

  it("offers presets that fit the café", async () => {
    const ids = presetsFor(await today()).map((p) => p.id);
    expect(ids).toContain("staffAfternoonMinusOne");
    expect(ids).toContain("hoursOpenSunday");
    expect(ids).not.toContain("hoursCloseSunday");
  });

  it("reports a missing business instead of throwing", async () => {
    resetMemoryStore();
    expect(await loadSimulationSetup(memoryStore)).toEqual({ ok: false, error: "no_business" });
  });
});

describe("runScenario", () => {
  it("runs every preset and returns ranges, verdict, sources and only translatable warnings", async () => {
    for (const p of presetsFor(await today())) {
      const r = await runScenario(memoryStore, { kind: p.kind, changes: p.changes }, p.id);
      expect(r.ok, p.id).toBe(true);
      if (!r.ok) continue;
      const d = r.result.delta.operatingProfit!;
      expect(d.p10).toBeLessThanOrEqual(d.p50);
      expect(d.p50).toBeLessThanOrEqual(d.p90);
      expect(r.result.source).toBe("simulated");
      expect(r.result.verdict).not.toBe("no_change");
      for (const w of r.result.warnings) expect(KNOWN_WARNINGS as readonly string[], w.code).toContain(w.code);
      // Every basis text the app or engine wrote has a translation code.
      for (const [text, code] of Object.entries(r.bases)) expect(code, text).not.toBeNull();
    }
  });

  it("a staff cut costs customers to longer waits, and says that rests on a guess", async () => {
    const r = await runScenario(
      memoryStore,
      { kind: "staffing", changes: [{ kind: "set_staff", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 16, toHour: 18, staff: 1 }] },
      "cut",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.delta.coversLostToWaits!.p50).toBeGreaterThan(0);
    expect(r.result.warnings.map((w) => w.code)).toContain("SERVICE_LOSS_ASSUMED");
    for (const k of ["waitPatienceMinutes", "slowServiceLoss"]) expect(r.bases[r.result.assumptionsUsed.find((a) => a.key === k)!.basis!]).toMatchObject({ code: k });
  });

  it("uses the owner's own guess for a new day and marks it as theirs", async () => {
    const r = await runScenario(
      memoryStore,
      { kind: "hours", changes: [{ kind: "set_hours", days: ["sun"], closed: false, open: 10, close: 16, newHourCovers: { low: 5, high: 15 } }] },
      "sunday",
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.result.scenario.openHours!.p50).toBe(r.result.baseline.openHours!.p50 + 6);
      expect(r.result.warnings.map((w) => w.code)).not.toContain("NEW_DAY_NO_ANCHOR");
    }
  });

  it("refuses an invalid draft without running", async () => {
    const bad = { kind: "staffing" as const, changes: [{ kind: "set_staff" as const, days: [], fromHour: 14, toHour: 12, staff: 1 }] };
    expect(draftProblems(bad).map((p) => p.problem).sort()).toEqual(["hoursOrder", "noDays"]);
    expect(await runScenario(memoryStore, bad, "x")).toEqual({ ok: false, error: "invalid" });
    expect(await runScenario(memoryStore, { kind: "staffing", changes: [] }, "x")).toEqual({ ok: false, error: "invalid" });
  });
});

describe("simulation text", () => {
  it("has words for every warning, metric and assumption the engine returns", async () => {
    for (const code of KNOWN_WARNINGS) expect(en.simulate.result.warnings[code], code).toBeTruthy();
    const r = await runScenario(memoryStore, { kind: "hours", changes: [{ kind: "set_hours", days: ["sat"], closed: true, open: 9, close: 17 }] }, "x");
    if (!r.ok) throw new Error(r.error);
    for (const a of r.result.assumptionsUsed) expect(en.simulate.result.assumptions[a.key], a.key).toBeTruthy();
  });
});
