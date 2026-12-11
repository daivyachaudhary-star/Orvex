/**
 * The decision log's data, as stored and as the screens read it. Client-safe: no server code.
 */
import type { AssumptionRecord, Driver, Verdict } from "@platform/engines";
import type { ScenarioDraft } from "../simulate/scenario";

/** Weekly metrics the log pins from a run. All are engine outputs ("simulated"). */
export const PINNED_METRICS = ["operatingProfit", "revenue", "labourCost", "coversServed", "coversLostToCapacity", "staffHours"] as const;
export type PinnedMetric = (typeof PINNED_METRICS)[number];

/** Numbers an owner can read off their till or payroll and enter at check-in. */
export const ACTUAL_METRICS = ["revenue", "labourCost", "coversServed", "staffHours"] as const;
export type ActualMetric = (typeof ACTUAL_METRICS)[number];

/** Fact key each actual is stored under (user_provided, as_of = end of the period). */
export const ACTUAL_FACT_KEY: Record<ActualMetric, string> = {
  revenue: "actual.revenue_weekly_net",
  labourCost: "actual.labour_cost_weekly",
  coversServed: "actual.customers_weekly",
  staffHours: "actual.staff_hours_weekly",
};

export interface Band {
  p10: number;
  p50: number;
  p90: number;
}

export interface PinnedPrediction {
  metrics: Partial<Record<PinnedMetric, { baseline: Band; scenario: Band; delta: Band & { probabilityPositive: number } }>>;
  verdict: Verdict;
  headline: string;
  /** Up to four assumptions that moved profit most, kept to rank explanations later. */
  drivers: Array<Pick<Driver, "key" | "swing">>;
}

export interface PinnedEngine {
  id: string;
  version: string;
  economicModel: string;
  seed: number;
  runs: number;
  inputDigest: string;
}

export interface Outcome {
  periodStart: string;
  periodEnd: string;
  /** Weeks the owner's numbers cover; actual values below are already per week. */
  weeks: number;
  actual: Partial<Record<ActualMetric, number>>;
  factIds: string[];
}

export type DecisionStatus = "considering" | "decided" | "reverted" | "dropped";

export interface Decision {
  id: string;
  title: string;
  description: string | null;
  status: DecisionStatus;
  decidedOn: string;
  kind: ScenarioDraft["kind"];
  startsOn: string;
  checkInOn: string;
  scenario: { draft: ScenarioDraft; name: string };
  prediction: PinnedPrediction;
  assumptions: AssumptionRecord[];
  engine: PinnedEngine;
  factsUsed: Array<{ key: string; version: number; id: string }>;
  outcome: Outcome | null;
  outcomeRecordedAt: string | null;
  createdAt: string;
}

export type NewDecision = Omit<Decision, "id" | "outcome" | "outcomeRecordedAt" | "createdAt">;
