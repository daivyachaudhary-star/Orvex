import { z } from "zod";
import type { Offering, Store } from "../store/types";
import { logActivity } from "../activity/log";

export const MenuItemSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  /** Required since 2026-12-21: revenue and profit need it. Older items without one are asked for it on the menu page. */
  unitPrice: z.number().positive().max(10000),
  /** What the ingredients for one cost, if the owner knows. Missing = estimated from the food cost share. */
  unitCost: z.number().min(0).max(10000).nullable().optional(),
  madeAhead: z.boolean(),
  category: z.string().max(40).nullable(),
});
export const MenuSchema = z.array(MenuItemSchema).max(200);
export type MenuItem = z.infer<typeof MenuItemSchema>;

export type SaveMenuResult = { ok: true; menu: Offering[] } | { ok: false; error: "invalid" | "duplicate" | "failed" };

/** Replace the live menu with `items`: update by id, add new ones, archive the rest (their sales history stays). */
export async function saveMenu(store: Store, businessId: string, raw: unknown): Promise<SaveMenuResult> {
  const parsed = MenuSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const items = parsed.data;
  const names = items.map((i) => i.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return { ok: false, error: "duplicate" };
  try {
    const current = await store.offerings(businessId);
    const keep = new Set(items.filter((i) => i.id).map((i) => i.id));
    // Archive first, so a removed item's name can be reused by a new one.
    for (const o of current) if (!keep.has(o.id)) await store.archiveOffering(businessId, o.id);
    const known = new Set(current.map((o) => o.id));
    const menu = await store.saveOfferings(
      businessId,
      items.map((i, position) => ({ ...(i.id && known.has(i.id) ? { id: i.id } : {}), name: i.name, unitPrice: i.unitPrice, unitCost: i.unitCost ?? null, madeAhead: i.madeAhead, category: i.category, position })),
    );
    await logMenuChanges(store, businessId, current, menu);
    return { ok: true, menu };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: /duplicate|unique/i.test(msg) ? "duplicate" : "failed" };
  }
}

/** Writes what the save changed into the activity log: items added or removed, and each price change. */
async function logMenuChanges(store: Store, businessId: string, before: Offering[], after: Offering[]) {
  const byId = new Map(before.map((o) => [o.id, o]));
  const kept = new Set(after.map((o) => o.id));
  const added = after.filter((o) => !byId.has(o.id)).map((o) => o.name);
  const removed = before.filter((o) => !kept.has(o.id)).map((o) => o.name);
  if (added.length || removed.length) await logActivity(store, businessId, { source: "user_provided", detail: { kind: "menu_saved", added: added.slice(0, 50), removed: removed.slice(0, 50) } });
  for (const o of after) {
    const was = byId.get(o.id);
    if (was && was.unitPrice !== o.unitPrice) await logActivity(store, businessId, { source: "user_provided", detail: { kind: "price_changed", item: o.name, from: was.unitPrice, to: o.unitPrice } });
  }
}
