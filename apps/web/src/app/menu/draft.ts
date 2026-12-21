import type { MenuDraftItem } from "@/components/menu-editor";

const money = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

/** A saved menu item as the editor's text fields. Plain module so both the server page and the client editor can call it. */
export const toDraft = (o: { id: string; name: string; unitPrice: number | null; unitCost: number | null; madeAhead: boolean; category: string | null }): MenuDraftItem => ({
  id: o.id,
  name: o.name,
  price: money(o.unitPrice),
  cost: money(o.unitCost),
  madeAhead: o.madeAhead,
  category: o.category,
});
