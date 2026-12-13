import { describe, expect, it } from "vitest";
import { runSampleScenario, sampleInput, sampleSetup, sweepOnInput } from "../src/lib/simulate/run";

describe("sample café", () => {
  it("is built only from labelled starting assumptions", () => {
    const input = sampleInput("2026-12-12");
    expect(input.staffing.source).toBe("default");
    expect(input.openingHours.source).toBe("default");
    expect(sampleSetup("2026-12-12").business.name).toBe("Sample café");
  });
  it("runs a what-if through the engine", () => {
    const r = runSampleScenario({ kind: "price", changes: [{ kind: "set_price", percent: 5, scope: "all", sharePercent: 50 }] }, "x", "2026-12-12");
    expect(r.ok).toBe(true);
  });
});

describe("slider sweep", () => {
  it("has a zero point at today's value and engine numbers elsewhere, fast enough to precompute", () => {
    const input = sampleInput("2026-12-12");
    const t0 = performance.now();
    const staff = sweepOnInput(input, "staff");
    const close = sweepOnInput(input, "close");
    const ms = performance.now() - t0;
    expect(staff.ok && close.ok).toBe(true);
    if (!staff.ok || !close.ok) return;
    expect(staff.points.find((p) => p.value === staff.current)).toMatchObject({ p50: 0 });
    expect(staff.points.some((p) => p.p50 !== 0)).toBe(true);
    for (const p of [...staff.points, ...close.points]) expect(p.p10).toBeLessThanOrEqual(p.p90);
    expect(ms).toBeLessThan(4000);
  });
});

describe("slider sweep: service quality", () => {
  it("one fewer person on sample-café afternoons saves less than the wages, and shows a range", () => {
    const staff = sweepOnInput(sampleInput("2026-12-12"), "staff");
    if (!staff.ok) throw new Error(staff.error);
    const one = staff.points.find((p) => p.value === staff.current - 1)!;
    // The wage saving alone was a flat +€280 (4 hours × 5 days × €14) before engine 0.3.0.
    expect(one.p50).toBeLessThan(280);
    expect(one.p10).toBeLessThan(one.p90);
  });
});

