import { LOCALE, type Lang } from "@/i18n";

/** "11 December 2026" in the screen's language. Dates are plain ISO days, so no time zone shifts. */
export function longDate(lang: Lang, iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
