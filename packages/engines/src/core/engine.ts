import type { z } from "zod";
import type { AssumptionRecord } from "./provenance";
import type { SimulatedDelta, SimulatedRange } from "./stats";

/**
 * Engines are grouped by economic model, not by industry.
 * A café, salon or gym is "capacity_service"; industries become presets on top.
 * Only capacity_service has an engine today.
 */
export type EconomicModel = "capacity_service" | "unit_retail" | "subscription" | "project_hourly";

export interface RunOptions {
  /** Fixed by default so the same inputs always give the same result. */
  seed?: number;
  /** Monte Carlo runs. */
  runs?: number;
  /** A change smaller than this share of baseline revenue (both p10 and p90) is "negligible". Default 0.005. */
  materialityShare?: number;
}

/** A day and clock hour a warning points at, e.g. { day: "mon", hour: 8 } for Monday 08:00–09:00. */
export interface Slot {
  day: string;
  hour: number;
}

export interface Warning {
  code: string;
  /** English text, for logs and as a fallback. Apps translate by `code` and `params`. */
  message: string;
  severity: "info" | "caution" | "serious";
  /** The values inside `message`, so an app can show the warning in another language. */
  params?: { count?: number; total?: number; slots?: Slot[]; day?: string; hours?: number[]; value?: number };
}

/** How much one uncertain assumption moves the headline number, others held at their most-likely value. */
export interface Driver {
  key: string;
  label: string;
  /** Headline value with this assumption at its low end. */
  atLow: number;
  /** Headline value with this assumption at its high end. */
  atHigh: number;
  swing: number;
  unit: string;
  /** The named range this assumption was drawn from (low / most likely / high). */
  range?: { low: number; mode: number; high: number };
  /**
   * Approximate share (0–1) of the headline's simulated spread that comes from this assumption alone:
   * (swing ÷ width of its range)² × variance of its range ÷ variance of the headline. A linear approximation.
   */
  uncertaintyShare?: number;
}

/** What the drivers' uncertainty shares leave over. */
export interface UncertaintySplit {
  /** Share of the headline's spread not explained by any single named assumption: week-to-week swings per hour and combinations. */
  otherShare: number;
  method: "linear_variance_approximation";
}

/**
 * likely_better / likely_worse: at least 80% of paired runs agree on the sign.
 * negligible: the whole p10–p90 range is too small to matter (see RunOptions.materialityShare).
 */
export type Verdict = "likely_better" | "likely_worse" | "uncertain" | "negligible" | "no_change";

/** The contract every engine returns, whatever the industry. */
export interface EngineResult<Detail = unknown> {
  source: "simulated";
  engine: { id: string; version: string; economicModel: EconomicModel };
  scenarioName: string;
  seed: number;
  runs: number;
  /** Hash of the parsed inputs and scenario. Store it with the result to re-explain it later. */
  inputDigest: string;
  headlineMetric: string;
  baseline: Record<string, SimulatedRange>;
  scenario: Record<string, SimulatedRange>;
  /** Paired scenario minus baseline, run on the same random draws. */
  delta: Record<string, SimulatedDelta>;
  verdict: Verdict;
  drivers: Driver[];
  /** How the headline's p10–p90 spread splits between the named assumptions and everything else. */
  uncertainty?: UncertaintySplit;
  assumptionsUsed: AssumptionRecord[];
  warnings: Warning[];
  detail: Detail;
}

export interface Engine<Input = unknown, Scenario = unknown, Detail = unknown> {
  id: string;
  version: string;
  economicModel: EconomicModel;
  description: string;
  inputSchema: z.ZodType<Input>;
  scenarioSchema: z.ZodType<Scenario>;
  /** Pure: no I/O, no clock, no network. Throws a ZodError on invalid input. */
  simulate(input: unknown, scenario: unknown, options?: RunOptions): EngineResult<Detail>;
}
