/** Plain-language text for a what-if's changes. Client- and server-safe. */
import { fill, type Dict } from "@/i18n";
import { WEEKDAYS, type ChangeDraft } from "./scenario";

const DAY_ORDER: readonly string[] = WEEKDAYS;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** "Mon–Fri" for a run of three or more days, "Mon, Wed" otherwise. */
export function daysLabel(t: Dict, days: string[]): string {
  const names = t.simulate.dayNames as Record<string, string>;
  const idx = days.map((d) => DAY_ORDER.indexOf(d)).sort((a, b) => a - b);
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  if (idx.length > 2 && consecutive) return `${names[DAY_ORDER[idx[0]!]!]}–${names[DAY_ORDER[idx.at(-1)!]!]}`;
  return idx.map((i) => names[DAY_ORDER[i]!]).join(", ");
}

export function describeChange(t: Dict, c: ChangeDraft): string {
  const s = t.decisions.change;
  if (c.kind === "set_price") {
    const p = `${c.percent > 0 ? "+" : c.percent < 0 ? "−" : ""}${Math.abs(c.percent)}%`;
    const scope = c.scope === "all" ? t.simulate.price.scopeAllText : fill(t.simulate.price.scopePartText, { share: `${c.sharePercent}%` });
    return fill(s.price, { p, scope });
  }
  const days = daysLabel(t, c.days);
  if (c.kind === "set_staff") return fill(s.staff, { days, from: hh(c.fromHour), to: hh(c.toHour), n: c.staff });
  if (c.kind === "owner_off") return fill(c.cover === "hire" ? s.ownerHire : s.ownerAlone, { days, from: hh(c.fromHour), to: hh(c.toHour) });
  if (c.closed) return fill(s.closed, { days });
  return fill(s.hours, { days, open: hh(c.open), close: hh(c.close) });
}
