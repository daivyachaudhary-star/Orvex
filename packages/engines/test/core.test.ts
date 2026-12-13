import { describe, expect, it } from "vitest";
import { SourcedNumberSchema, SourcedUncertainSchema, digest, EngineRegistry, createDefaultRegistry } from "../src";
import { createRng, sampleTriangular } from "../src/core/random";
import { summarize } from "../src/core/stats";

describe("provenance", () => {
  it("accepts the three input sources", () => {
    for (const source of ["verified", "user_provided"] as const) expect(SourcedNumberSchema.parse({ value: 1, source }).source).toBe(source);
    expect(SourcedNumberSchema.parse({ value: 1, source: "default", basis: "x" }).source).toBe("default");
  });
  it("rejects a default with no basis", () => {
    expect(() => SourcedNumberSchema.parse({ value: 1, source: "default" })).toThrow(/basis/);
  });
  it("rejects 'simulated' as an input source", () => {
    expect(() => SourcedNumberSchema.parse({ value: 1, source: "simulated" })).toThrow();
  });
  it("rejects a range out of order", () => {
    expect(() => SourcedUncertainSchema.parse({ value: { low: 3, mode: 2, high: 4 }, source: "user_provided" })).toThrow(/low <= mode/);
  });
});

describe("random and stats", () => {
  it("is reproducible from a seed", () => {
    const a = createRng(42), b = createRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("triangular samples stay inside the range and centre near the mean", () => {
    const rng = createRng(1);
    const r = { low: 10, mode: 20, high: 40 };
    const xs = Array.from({ length: 20000 }, () => sampleTriangular(rng, r));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...xs)).toBeLessThanOrEqual(40);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(mean).toBeCloseTo((10 + 20 + 40) / 3, 0);
  });
  it("summaries are ordered and labelled simulated", () => {
    const s = summarize([5, 1, 3, 2, 4], "EUR");
    expect(s.p10).toBeLessThanOrEqual(s.p50);
    expect(s.p50).toBeLessThanOrEqual(s.p90);
    expect(s.p50).toBe(3);
    expect(s.source).toBe("simulated");
  });
});

describe("digest", () => {
  it("ignores key order", () => {
    expect(digest({ a: 1, b: { c: 2, d: 3 } })).toBe(digest({ b: { d: 3, c: 2 }, a: 1 }));
    expect(digest({ a: 1 })).not.toBe(digest({ a: 2 }));
  });
});

describe("registry", () => {
  it("lists the café engine under its economic model", () => {
    const list = createDefaultRegistry().list();
    expect(list).toEqual([expect.objectContaining({ id: "cafe-hourly", economicModel: "capacity_service" })]);
  });
  it("refuses duplicate ids and unknown lookups", () => {
    const reg = createDefaultRegistry();
    expect(() => reg.register(reg.get("cafe-hourly"))).toThrow(/already/);
    expect(() => new EngineRegistry().get("retail")).toThrow(/unknown/);
  });
});

describe("histogram", () => {
  it("counts every run once, in equal bins, outliers in the end bins", async () => {
    const { histogram } = await import("../src/core/stats");
    const values = Array.from({ length: 1000 }, (_, i) => i - 500).concat([99999, -99999]);
    const h = histogram(values, 10);
    expect(h.runs).toBe(1002);
    expect(h.bins).toHaveLength(10);
    expect(h.bins.reduce((s, b) => s + b.runs, 0)).toBe(1002);
    const w = h.bins[0]!.to - h.bins[0]!.from;
    for (const b of h.bins) expect(b.to - b.from).toBeCloseTo(w, 1);
  });
});
