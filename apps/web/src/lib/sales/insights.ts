import { sales } from "@platform/engines";
import type { Business, Offering, SalesRow, Store } from "../store/types";
import { addDays, todayIn } from "./day";

/** How far back the insights look. Enough for weekday patterns without dragging in last season. */
export const HISTORY_DAYS = 120;

export type SalesSetup =
  | { ok: false; error: "signed_out" | "no_business" }
  | { ok: true; business: Business; today: string; menu: Offering[] };

export async function loadSalesSetup(store: Store): Promise<SalesSetup> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const business = await store.getMyBusiness();
  if (!business || business.status !== "active") return { ok: false, error: "no_business" };
  return { ok: true, business, today: todayIn(business.timezone), menu: await store.offerings(business.id) };
}

export function toEngine(menu: Offering[], rows: SalesRow[], archivedIds: string[] = []) {
  const products: sales.SalesProduct[] = menu.map((o) => ({ id: o.id, name: o.name, unitPrice: o.unitPrice, madeAhead: o.madeAhead }));
  const live = new Set(menu.map((o) => o.id));
  const entries: sales.SalesEntry[] = rows
    .filter((r) => live.has(r.offeringId) || archivedIds.includes(r.offeringId))
    .map((r) => ({ day: r.day, productId: r.offeringId, sold: r.sold, unsold: r.unsold, origin: r.origin }));
  return { products, entries };
}

/** Insights for the live menu, with suggestions for `forDay` (default: tomorrow). */
export async function computeInsights(store: Store, business: Business, menu: Offering[], today: string, forDay?: string) {
  const target = forDay ?? addDays(today, 1);
  const rows = await store.sales(business.id, addDays(today, -HISTORY_DAYS), today);
  const { products, entries } = toEngine(menu, rows);
  const insights = sales.analyzeSales(products, entries, { forDay: target });
  const fromTill = rows.some((r) => r.origin === "till");
  return { insights, fromTill, rows };
}
