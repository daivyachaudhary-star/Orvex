import { describe, expect, it } from "vitest";
import { cafeHourly } from "../src/index";
import { learnFromDays, type LearnDay } from "../src/engines/cafe-hourly/learn";
import { sampleCafe } from "../fixtures/sample-cafe";

const dayAt = (i: number) => new Date(Date.UTC(2026, 8, 7 + i)).toISOString().slice(0, 10); // 0 = Monday 7 Sep 2026
const series = (n: number, actual: (i: number) => number | null, profile = 100): LearnDay[] => Array.from({ length: n }, (_, i) => ({ day: dayAt(i), profile, actual: actual(i) }));

describe("learnFromDays", () => {
  it("uses the profile with an assumed, wide range until there are days to learn from", () => {
    const [first] = learnFromDays(series(1, () => 60));
    expect(first).toMatchObject({ p50: 100, learnedFromDays: 0 });
    expect(first!.p10).toBeLessThan(80);
    expect(first!.p90).toBeGreaterThan(120);
  });

  it("never looks at the day itself or anything inside the horizon", () => {
    const a = learnFromDays(series(40, () => 100));
    const b = learnFromDays(series(40, (i) => (i >= 33 ? 900 : 100)));
    expect(b[39]).toEqual(a[39]); // day 39 may use days up to 32
    expect(learnFromDays(series(40, (i) => (i >= 32 ? 900 : 100)))[39]!.p50).toBeGreaterThan(a[39]!.p50);
  });

  it("follows a lasting change in level", () => {
    const r = learnFromDays(series(60, (i) => (i < 30 ? 100 : 160)));
    expect(r[29]!.p50).toBeCloseTo(100, 0);
    expect(r[59]!.p50).toBeGreaterThan(145);
  });

  it("learns a weekday pattern the profile lacks", () => {
    const r = learnFromDays(series(63, (i) => (i % 7 === 5 ? 160 : 100)));
    expect(r[61]!.p50 / r[60]!.p50).toBeGreaterThan(1.35); // Saturday against Friday
  });

  it("is not thrown by one freak day, zeros or gaps", () => {
    const calm = learnFromDays(series(40, () => 100))[39]!;
    const freak = learnFromDays(series(40, (i) => (i === 32 ? 2 : i === 20 ? 0 : i % 9 === 4 ? null : 100)))[39]!;
    expect(freak.p50).toBeGreaterThan(80);
    for (const v of [calm.p10, freak.p10, freak.p50, freak.p90]) expect(Number.isFinite(v)).toBe(true);
  });

  it("narrows for a steady café and widens for a jumpy one", () => {
    const width = (f: (i: number) => number) => { const x = learnFromDays(series(90, f))[89]!; return (x.p90 - x.p10) / x.p50; };
    const steady = width((i) => 100 + (i % 3));
    const jumpy = width((i) => 100 * [0.6, 1.5, 1, 0.7, 1.3][(i * 3 + Math.floor(i / 5)) % 5]!);
    expect(steady).toBeLessThan(jumpy / 2);
  });
});

describe("backtest with learning", () => {
  it("scores the learned prediction and the profile alone on the same days", () => {
    const typical = cafeHourly.backtest(sampleCafe, series(7, () => null).map((d) => ({ day: d.day }))).days.map((d) => d.profileOnly!.revenue.p50);
    const days = Array.from({ length: 42 }, (_, i) => ({ day: dayAt(i), revenueNet: typical[i % 7]! * 1.4 }));
    const b = cafeHourly.backtest(sampleCafe, days);
    expect(b.revenue!.days).toBe(b.profileOnly.revenue!.days);
    expect(b.profileOnly.revenue!.meanAbsPctError).toBeCloseTo(0.4, 2);
    expect(b.revenue!.meanAbsPctError).toBeLessThan(0.2);
    expect(b.readout).toContain("profile_too_low");
    expect(b.days[0]!.learnedFromDays.revenue).toBe(0);
    expect(b.days[41]!.learnedFromDays.revenue).toBe(35);
  });
});
