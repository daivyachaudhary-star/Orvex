/** p10 / p50 / p90 of a simulated quantity. Always labelled "simulated". */
export interface SimulatedRange {
  p10: number;
  p50: number;
  p90: number;
  mean: number;
  unit: string;
  source: "simulated";
}

export interface SimulatedDelta extends SimulatedRange {
  /** Share of simulation runs where the change was above zero. A model probability, not a forecast. */
  probabilityPositive: number;
}

function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const a = sorted[lo]!;
  const b = sorted[hi]!;
  return a + (b - a) * (idx - lo);
}

const round = (x: number, dp = 2) => Math.round(x * 10 ** dp) / 10 ** dp;

export function summarize(values: number[], unit: string, dp = 2): SimulatedRange {
  const sorted = [...values].sort((x, y) => x - y);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return {
    p10: round(quantileSorted(sorted, 0.1), dp),
    p50: round(quantileSorted(sorted, 0.5), dp),
    p90: round(quantileSorted(sorted, 0.9), dp),
    mean: round(mean, dp),
    unit,
    source: "simulated",
  };
}

export function summarizeDelta(values: number[], unit: string, dp = 2): SimulatedDelta {
  const positive = values.filter((v) => v > 0).length / values.length;
  return { ...summarize(values, unit, dp), probabilityPositive: round(positive, 3) };
}

export interface Histogram {
  /** Equal-width bins from the 1st to the 99th percentile; the few runs outside are counted in the end bins. */
  bins: Array<{ from: number; to: number; runs: number }>;
  runs: number;
}

/** How the simulated runs spread out, for drawing. Counts only: no smoothing, nothing invented. */
export function histogram(values: number[], count = 24, dp = 2): Histogram {
  const sorted = [...values].sort((x, y) => x - y);
  let lo = quantileSorted(sorted, 0.01);
  let hi = quantileSorted(sorted, 0.99);
  if (!(hi > lo)) {
    lo -= 1;
    hi += 1;
  }
  const w = (hi - lo) / count;
  const runs = new Array<number>(count).fill(0);
  for (const v of values) runs[Math.min(count - 1, Math.max(0, Math.floor((v - lo) / w)))]!++;
  return { bins: runs.map((n, i) => ({ from: round(lo + i * w, dp), to: round(lo + (i + 1) * w, dp), runs: n })), runs: values.length };
}
