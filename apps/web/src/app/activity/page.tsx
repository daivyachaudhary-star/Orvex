import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { readActivity } from "@/lib/activity/log";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ActivityScreen } from "@/components/activity/activity-screen";

const LIMIT = 200;

export default async function ActivityPage() {
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  const { lang, t } = await getI18n();
  if (!biz || biz.status !== "active") {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.profile.noBusiness}</p>
        <Link href="/onboarding" className={buttonClass("primary")}>{t.landing.cta}</Link>
      </Card>
    );
  }
  const { events, available } = await readActivity(store, biz.id, LIMIT);
  return <ActivityScreen t={t} lang={lang} currency={biz.currency} events={events} available={available} limit={LIMIT} />;
}
