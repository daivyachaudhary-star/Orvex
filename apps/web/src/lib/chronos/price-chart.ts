/**
 * The price chart under a CHRONOS answer. The app draws it, not the model: whenever a price simulation
 * was run or looked at in this turn, the engine runs the same change at a row of sizes. So the chart
 * works the same with the built-in model and with a real one, and no point on it can be made up.
 */
import type { Store } from "../store/types";
import { curvePercents, priceCurve } from "../simulate/run";
import type { PriceChartData, SimRef } from "./types";

type PriceChange = { kind: "set_price"; percent: number; scope: "all" | "part"; sharePercent: number };

const priceOf = (s: SimRef): PriceChange | null => {
  if (s.draft?.kind !== "price") return null;
  const c = s.draft.changes.find((x) => x.kind === "set_price");
  return c && c.kind === "set_price" ? c : null;
};

/** `used`: simulations this answer ran or looked at, in order. The latest price one decides the curve. */
export async function buildPriceChart(store: Store, used: SimRef[]): Promise<PriceChartData | null> {
  const priced = used.map((s) => ({ s, c: priceOf(s) })).filter((x): x is { s: SimRef; c: PriceChange } => x.c !== null);
  const last = priced.at(-1);
  if (!last) return null;
  const sameKind = (c: PriceChange) => c.scope === last.c.scope && (c.scope === "all" || c.sharePercent === last.c.sharePercent);
  const seen = new Set<number>();
  const discussed = priced
    .filter((x) => sameKind(x.c) && !seen.has(x.c.percent) && seen.add(x.c.percent))
    .map((x) => ({ percent: x.c.percent, simulationId: x.s.id, name: x.s.name }));
  const curve = await priceCurve(store, last.c.scope, last.c.sharePercent, curvePercents(discussed.map((d) => d.percent)));
  if (!curve.ok) return null;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    scope: curve.scope,
    sharePercent: curve.sharePercent,
    currency: curve.unit.split("/")[0] ?? "",
    points: curve.points.map((p) => ({ percent: p.percent, p10: round(p.p10), p50: round(p.p50), p90: round(p.p90) })),
    discussed,
  };
}
