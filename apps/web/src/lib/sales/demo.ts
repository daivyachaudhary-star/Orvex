import { sales } from "@platform/engines";
import type { Store } from "../store/types";

/**
 * Demo mode only: add the sample items to the menu and fill the last five weeks with clearly
 * fake sales, so the insights page has something to show. Never offered with a real database.
 */
export async function loadSampleSales(store: Store, businessId: string, today: string, names: Record<string, string>) {
  const sample = sales.sampleCafeSales(sales.addDays(today, 1), 5);
  const label = (id: string) => names[id] ?? sample.products.find((p) => p.id === id)!.name;
  const key = (n: string) => n.trim().toLowerCase();
  const existing = new Set((await store.offerings(businessId)).map((o) => key(o.name)));
  const menu = await store.saveOfferings(
    businessId,
    sample.products
      .filter((p) => !existing.has(key(label(p.id))))
      .map((p) => ({ name: label(p.id), category: p.madeAhead ? "food" : "drink", unitPrice: p.unitPrice ?? null, madeAhead: p.madeAhead })),
  );
  const idFor = new Map(sample.products.map((p) => [p.id, menu.find((o) => key(o.name) === key(label(p.id)))]));
  const rows = sample.entries.flatMap((e) => {
    const o = idFor.get(e.productId);
    return o ? [{ day: e.day, offeringId: o.id, sold: e.sold, unsold: o.madeAhead ? e.unsold : null }] : [];
  });
  await store.upsertSales(businessId, rows, "manual");
  return rows.length;
}
