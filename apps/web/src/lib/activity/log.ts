import type { Store } from "../store/types";
import type { CafeResult } from "../simulate/run";
import type { ActivityEvent, NewActivity, ProfitBand } from "./types";

/**
 * Add one event to the business's activity log. Never fails the action it records: if the log
 * can't be written (for example, its migration hasn't been run yet), the owner's change still
 * stands and the problem is only written to the server log.
 */
export async function logActivity(store: Store, businessId: string, e: NewActivity): Promise<void> {
  try {
    await store.addActivity(businessId, e);
  } catch (err) {
    console.warn("[activity] could not log", e.detail.kind, err instanceof Error ? err.message : err);
  }
}

/** Reads the log; an empty list if it can't be read (for example, before the migration is run). */
export async function readActivity(store: Store, businessId: string, limit: number): Promise<{ events: ActivityEvent[]; available: boolean }> {
  try {
    return { events: await store.listActivity(businessId, limit), available: true };
  } catch (err) {
    console.warn("[activity] could not read", err instanceof Error ? err.message : err);
    return { events: [], available: false };
  }
}

/** The weekly profit change of a run, whole euros, for the log. */
export function profitBand(r: Pick<CafeResult, "delta">): ProfitBand | null {
  const d = r.delta.operatingProfit;
  return d ? { p10: Math.round(d.p10), p50: Math.round(d.p50), p90: Math.round(d.p90), chanceUp: Math.round(d.probabilityPositive * 100) / 100 } : null;
}

/** Same what-if run again within this many minutes is not logged twice (the owner tweaking and re-running). */
const REPEAT_MINUTES = 10;

/** True when the newest simulation event is the same change, run in the last few minutes. */
export async function isRepeatRun(store: Store, businessId: string, draftJson: string, now = Date.now()): Promise<boolean> {
  const { events } = await readActivity(store, businessId, 5);
  const last = events.find((e) => e.detail.kind === "simulation_run");
  if (!last || last.detail.kind !== "simulation_run") return false;
  return JSON.stringify(last.detail.draft) === draftJson && now - Date.parse(last.createdAt) < REPEAT_MINUTES * 60_000;
}
