/**
 * A what-if in a link: /simulate?draft=… opens the change form already filled in.
 * Used by CHRONOS's "Open in Try a change" button. The link is checked on the way in, so a
 * hand-edited link can only ever fill the form with a valid change, never run anything.
 */
import { z } from "zod";
import { CHANGE_OF_KIND, PRICE_PERCENT, WEEKDAYS, type ScenarioDraft } from "./scenario";

const Weekday = z.enum(WEEKDAYS);
const Hour = z.number().int().min(0).max(24);
const Change = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("set_staff"), days: z.array(Weekday).min(1).max(7), fromHour: Hour, toHour: Hour, staff: z.number().int().min(0).max(30) }),
  z.object({
    kind: z.literal("set_hours"),
    days: z.array(Weekday).min(1).max(7),
    closed: z.boolean(),
    open: Hour,
    close: Hour,
    newHourCovers: z.object({ low: z.number().min(0), high: z.number().min(0) }).nullable().optional(),
  }),
  z.object({ kind: z.literal("owner_off"), days: z.array(Weekday).min(1).max(7), fromHour: Hour, toHour: Hour, cover: z.enum(["hire", "none"]) }),
  z.object({ kind: z.literal("set_price"), percent: z.number().min(PRICE_PERCENT.min).max(PRICE_PERCENT.max), scope: z.enum(["all", "part"]), sharePercent: z.number().min(1).max(100) }),
]);
const Payload = z.object({ kind: z.enum(["staffing", "hours", "price", "owner"]), changes: z.array(Change).min(1).max(7), name: z.string().max(120).optional() });

export function draftHref(draft: ScenarioDraft, name?: string): string {
  return `/simulate?draft=${encodeURIComponent(JSON.stringify({ kind: draft.kind, changes: draft.changes, ...(name ? { name: name.slice(0, 120) } : {}) }))}`;
}

export function parseDraftParam(raw: string | undefined | null): { draft: ScenarioDraft; name: string | null } | null {
  if (!raw || raw.length > 4000) return null;
  try {
    const p = Payload.safeParse(JSON.parse(raw));
    if (!p.success) return null;
    // A run holds one kind of change only.
    const want = CHANGE_OF_KIND[p.data.kind];
    if (p.data.changes.some((c) => c.kind !== want)) return null;
    return { draft: { kind: p.data.kind, changes: p.data.changes as ScenarioDraft["changes"] }, name: p.data.name ?? null };
  } catch {
    return null;
  }
}
