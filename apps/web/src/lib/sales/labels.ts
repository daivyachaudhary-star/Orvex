import { LOCALE, type Dict, type Lang } from "@/i18n";
import { addDays, weekdayOf } from "./day";

/** "today", "yesterday" or e.g. "Tue 9 Dec". */
export function dayLabel(t: Dict, lang: Lang, day: string, today: string): string {
  if (day === today) return t.sales.entry.today;
  if (day === addDays(today, -1)) return t.sales.entry.yesterday;
  return formatDay(t, lang, day);
}

export function formatDay(t: Dict, lang: Lang, day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const date = d.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", timeZone: "UTC" });
  return `${t.sales.weekdaysShort[weekdayOf(day)]} ${date}`;
}
