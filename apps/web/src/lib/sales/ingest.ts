import type { Offering, SalesInput, Store } from "../store/types";
import type { CsvSalesRow } from "./csv";

const key = (n: string) => n.trim().toLowerCase();

export interface ImportPlan {
  /** Rows matched to a product (existing, or new if createMissing). */
  matched: number;
  /** Product names in the file that are not on the menu yet. */
  newNames: string[];
  days: number;
  firstDay: string | null;
  lastDay: string | null;
}

export function planImport(menu: Offering[], rows: CsvSalesRow[]): ImportPlan {
  const known = new Set(menu.map((o) => key(o.name)));
  const newNames = [...new Map(rows.filter((r) => !known.has(key(r.name))).map((r) => [key(r.name), r.name.trim()])).values()];
  const days = [...new Set(rows.map((r) => r.day))].sort();
  return { matched: rows.length, newNames, days: days.length, firstDay: days[0] ?? null, lastDay: days.at(-1) ?? null };
}

/**
 * Write parsed rows through the store's one sales door. Names not on the menu are added
 * (made ahead only if the file counts leftovers for them). A future till connector maps its
 * product ids the same way and writes with origin "till".
 */
export async function importSales(store: Store, businessId: string, rows: CsvSalesRow[]): Promise<{ imported: number; created: number }> {
  let menu = await store.offerings(businessId);
  const plan = planImport(menu, rows);
  if (plan.newNames.length > 0) {
    const countsLeftovers = (n: string) => rows.some((r) => key(r.name) === key(n) && r.unsold !== null);
    menu = await store.saveOfferings(
      businessId,
      plan.newNames.map((name) => ({ name, category: null, unitPrice: null, madeAhead: countsLeftovers(name) })),
    );
  }
  const byName = new Map(menu.map((o) => [key(o.name), o]));
  const inputs: SalesInput[] = rows.map((r) => {
    const o = byName.get(key(r.name))!;
    return { day: r.day, offeringId: o.id, sold: r.sold, unsold: o.madeAhead ? r.unsold : null };
  });
  // Chunks keep each database call small.
  for (let i = 0; i < inputs.length; i += 500) await store.upsertSales(businessId, inputs.slice(i, i + 500), "csv");
  return { imported: inputs.length, created: plan.newNames.length };
}
