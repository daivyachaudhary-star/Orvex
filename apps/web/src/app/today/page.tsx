import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { loadIdeas, loadToday } from "@/lib/today/load";
import { draftHref } from "@/lib/simulate/draft-url";
import { TodayView, type TodayLinks } from "@/components/today/today-view";

/** The owner's home screen: their day at a glance. Reads only. */
export default async function TodayPage() {
  const store = getStore();
  const r = await loadToday(store);
  if (!r.ok) redirect(r.error === "signed_out" ? "/login" : "/onboarding");
  const { lang, t } = await getI18n();
  const links: TodayLinks = {
    decision: (id) => `/decisions/${id}`,
    decisions: "/decisions",
    tryDraft: (d, name) => draftHref(d, name),
    tryBase: "/simulate",
    activity: "/activity",
    sales: "/sales",
    menu: "/menu",
    chronos: "/chronos",
    profile: "/profile",
  };
  // Not awaited: the CHRONOS note streams in once the engine has tried the ready-made changes.
  return <TodayView t={t} lang={lang} data={r.data} links={links} ideas={loadIdeas(store)} />;
}
