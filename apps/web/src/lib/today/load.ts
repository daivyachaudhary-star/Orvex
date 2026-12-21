import type { Store } from "../store/types";
import { readActivity } from "../activity/log";
import { addDays, todayIn } from "../sales/day";
import { computeInsights } from "../sales/insights";
import { loadSimulationSetup, runScenario } from "../simulate/run";
import { buildDecisions, buildSales, buildSims, buildTomorrow, buildTrend, type TodayData } from "./build";
import { rankIdeas, type Idea } from "./ideas";

export type TodayLoad = { ok: true; data: TodayData } | { ok: false; error: "signed_out" | "no_business" };

/** Everything the owner's Today screen shows, read from their own data. Nothing is changed. */
export async function loadToday(store: Store): Promise<TodayLoad> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  const today = todayIn(biz.timezone);
  const menu = await store.offerings(biz.id);
  const [{ insights, rows }, decisions, activity] = await Promise.all([
    computeInsights(store, biz, menu, today),
    store.listDecisions(biz.id),
    readActivity(store, biz.id, 40),
  ]);
  // Archived items still count for past days, so read their names from the rows' offerings where we can.
  const names = new Map(menu.map((o) => [o.id, o]));
  return {
    ok: true,
    data: {
      business: { name: biz.name, currency: biz.currency },
      today,
      sample: false,
      sales: buildSales(menu, names, rows.filter((r) => r.day >= addDays(today, -60)), today),
      tomorrow: buildTomorrow(insights),
      decisions: buildDecisions(decisions, today),
      sims: buildSims(activity.events),
      activity: { events: activity.events.slice(0, 6), available: activity.available },
      trend: buildTrend(names, rows, today),
    },
  };
}

/** The best ready-made changes for this week. Slow (one engine run per idea), so the screen streams it in. */
export async function loadIdeas(store: Store): Promise<Idea[]> {
  const setup = await loadSimulationSetup(store);
  if (!setup.ok) return [];
  return rankIdeas((d, n) => runScenario(store, d, n), setup.today);
}
