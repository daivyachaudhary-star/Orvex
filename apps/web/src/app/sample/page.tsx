import { getI18n } from "@/i18n/server";
import { demoCafe } from "@/lib/demo/cafe";
import { rankIdeas } from "@/lib/today/ideas";
import { runSampleScenario, sampleSetup } from "@/lib/simulate/run";
import { TodayView, type TodayLinks } from "@/components/today/today-view";
import { sampleLinks, sampleToday } from "./links";

/** The demo café's Today screen: the same screen an owner gets, on invented history. Nothing is saved. */
export default async function SamplePage() {
  const { lang, t } = await getI18n();
  const today = sampleToday();
  const demo = demoCafe(today, t);
  const links: TodayLinks = sampleLinks();
  const ideas = rankIdeas((d, n) => runSampleScenario(d, n, today), sampleSetup(today).today);
  return <TodayView t={t} lang={lang} data={demo.data} links={links} ideas={ideas} />;
}
