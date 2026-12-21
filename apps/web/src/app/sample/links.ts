import type { TodayLinks } from "@/components/today/today-view";
import { draftHref } from "@/lib/simulate/draft-url";
import { todayIn } from "@/lib/decisions/record";

/** The demo café lives in Tallinn. */
export const sampleToday = () => todayIn("Europe/Tallinn");

/** Links inside the demo: everything stays under /sample; pages that need an account are hidden. */
export function sampleLinks(): TodayLinks {
  return {
    decision: (id) => `/sample/decisions/${id}`,
    decisions: "/sample/decisions",
    tryDraft: (d, name) => draftHref(d, name).replace(/^\/simulate/, "/sample/try"),
    tryBase: "/sample/try",
    activity: "/sample/activity",
    sales: null,
    menu: null,
    chronos: null,
    profile: null,
  };
}
