import { z } from "zod";
import type { Offering, Store } from "../store/types";

export const MenuItemSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  unitPrice: z.number().min(0).max(10000).nullable(),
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
      items.map((i, position) => ({ ...(i.id && known.has(i.id) ? { id: i.id } : {}), name: i.name, unitPrice: i.unitPrice, madeAhead: i.madeAhead, category: i.category, position })),
    );
    return { ok: true, menu };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: /duplicate|unique/i.test(msg) ? "duplicate" : "failed" };
  }
}
