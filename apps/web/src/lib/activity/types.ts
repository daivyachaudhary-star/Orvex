/**
 * The activity log: an append-only list of what happened in a business. Client-safe: no server code.
 * Every event carries the source of its numbers, so the screens label it like everything else.
 */
import type { ScenarioDraft } from "../simulate/scenario";

export type ActivitySource = "verified" | "user_provided" | "default" | "simulated";
/** owner: did it themselves · chronos: confirmed something CHRONOS proposed. */
export type ActivityActor = "owner" | "chronos";

/** A likely weekly profit change with its range, as the engine gave it. */
export interface ProfitBand {
  p10: number;
  p50: number;
  p90: number;
  /** 0..1 */
  chanceUp: number;
}

export type ActivityDetail =
  | { kind: "fact_edited"; key: string; from: unknown; to: unknown; fromSource: ActivitySource | null }
  | { kind: "menu_saved"; added: string[]; removed: string[] }
  | { kind: "price_changed"; item: string; from: number | null; to: number | null }
  | { kind: "simulation_run"; name: string; scenarioKind: ScenarioDraft["kind"]; draft: ScenarioDraft; verdict: string; profit: ProfitBand | null }
  | { kind: "decision_recorded"; decisionId: string; title: string; checkInOn: string; profit: ProfitBand | null }
  | { kind: "check_in_recorded"; decisionId: string; title: string; inside: number; total: number }
  | { kind: "sales_saved"; days: string[]; rows: number; via: "entry" | "csv" }
  /** Every recorded sale removed. first/last: the range that was removed; taps null = per-sale log kept. */
  | { kind: "sales_deleted"; rows: number; taps: number | null; first: string | null; last: string | null };

export type ActivityKind = ActivityDetail["kind"];
export const ACTIVITY_KINDS: ActivityKind[] = ["fact_edited", "menu_saved", "price_changed", "simulation_run", "decision_recorded", "check_in_recorded", "sales_saved", "sales_deleted"];

export interface NewActivity {
  actor?: ActivityActor;
  source: ActivitySource;
  detail: ActivityDetail;
}

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  actor: ActivityActor;
  source: ActivitySource;
  detail: ActivityDetail;
  createdAt: string;
}
