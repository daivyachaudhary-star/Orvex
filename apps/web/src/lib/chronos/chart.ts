/**
 * The price curve under a CHRONOS answer. The app draws it, not the model: when a price simulation was run
 * or looked at in this turn, the engine runs the same change at a row of sizes.
 * So it works the same with the built-in model and with a real one, and no point on it can be made up.
 */
import type { Store } from "../store/types";
import { chartCurve, curvePercents } from "../simulate/run";
import type { DayToday, ScenarioDraft, PriceChangeDraft } from "../simulate/scenario";
import type { ChronosChart, SimRef } from "./types";

type Row = Array<{ x: number; draft: ScenarioDraft | null }>;

/** One way of drawing a simulation: which axis, where today sits, where this simulation sits, and the row to run. */
interface Plan {
  kind: ChronosChart["kind"];
  /** Simulations with the same family can share one chart. */
  family: string;
  x: number;
  today: number | null;
  meta: Pick<ChronosChart, "scope" | "sharePercent">;
  row: (week: DayToday[], marks: number[]) => Row | null;
}

function pricePlan(c: PriceChangeDraft): Plan {
  return {
    kind: "price",
    family: `price:${c.scope}:${c.scope === "part" ? c.sharePercent : ""}`,
    x: c.percent,
    today: 0,
    meta: { scope: c.scope, sharePercent: c.sharePercent },
    row: (_week, marks) =>
      curvePercents(marks).map((p) => ({ x: p, draft: p === 0 ? null : { kind: "price", changes: [{ kind: "set_price", percent: p, scope: c.scope, sharePercent: c.sharePercent }] } })),
  };
}

export function planFor(draft: ScenarioDraft, _week: DayToday[]): Plan | null {
  const ch = draft?.changes ?? [];
  if (!ch.length) return null;
  if (draft.kind === "price") {
    const c = ch.find((x) => x.kind === "set_price");
    return c && c.kind === "set_price" ? pricePlan(c) : null;
  }
  return null; // Staffing and hours answers get the outcome chart only (Love, 2026-12-13).
}

/** `used`: simulations this answer ran or looked at, in order. The latest one that can be drawn decides the chart. */
export async function buildChart(store: Store, used: SimRef[]): Promise<ChronosChart | null> {
  if (!used.length) return null;
  let plan: Plan | null = null;
  const discussed: ChronosChart["discussed"] = [];
  const res = await chartCurve(store, (week) => {
    const plans = used.map((s) => ({ s, p: planFor(s.draft, week) }));
    plan = plans.filter((x) => x.p).at(-1)?.p ?? null;
    if (!plan) return null;
    const p = plan as Plan;
    for (const x of plans) if (x.p?.family === p.family && !discussed.some((d) => d.x === x.p!.x)) discussed.push({ x: x.p.x, simulationId: x.s.id, name: x.s.name });
    return p.row(week, discussed.map((d) => d.x));
  });
  const p = plan as Plan | null;
  if (!res.ok || !p || res.points.length < 3) return null;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    kind: p.kind,
    ...p.meta,
    currency: res.currency,
    today: p.today,
    points: res.points.map((q) => ({ x: q.x, p10: round(q.p10), p50: round(q.p50), p90: round(q.p90) })),
    discussed: discussed.filter((d) => res.points.some((q) => q.x === d.x)),
  };
}
