import { z } from "zod";
import type { Store } from "../store/types";
import { isDay } from "./day";

const Count = z.number().int().min(0).max(100000);
export const DayEntrySchema = z.object({
  day: z.string().refine(isDay, "bad day"),
  rows: z.array(z.object({ offeringId: z.string().min(1), sold: Count, unsold: Count.nullable() })).max(300),
});

export type SaveDayResult = { ok: true } | { ok: false; error: "invalid" | "future" | "failed" };

/** Save one day from the end-of-day screen. Products on the screen are saved even at 0: a counted zero is data. */
export async function saveDay(store: Store, businessId: string, today: string, raw: unknown): Promise<SaveDayResult> {
  const parsed = DayEntrySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { day, rows } = parsed.data;
  if (day > today) return { ok: false, error: "future" };
  const menu = new Map((await store.offerings(businessId)).map((o) => [o.id, o]));
  if (rows.some((r) => !menu.has(r.offeringId))) return { ok: false, error: "invalid" };
  try {
    await store.upsertSales(
      businessId,
      rows.map((r) => ({ day, offeringId: r.offeringId, sold: r.sold, unsold: menu.get(r.offeringId)!.madeAhead ? r.unsold : null })),
      "manual",
    );
    return { ok: true };
  } catch {
    return { ok: false, error: "failed" };
  }
}
