import { getI18n } from "@/i18n/server";
import { demoCafe } from "@/lib/demo/cafe";
import { ActivityScreen } from "@/components/activity/activity-screen";
import { sampleToday } from "../links";

export default async function SampleActivityPage() {
  const { lang, t } = await getI18n();
  const demo = demoCafe(sampleToday(), t);
  return <ActivityScreen t={t} lang={lang} currency={demo.data.business.currency} events={demo.events} available limit={200} />;
}
