import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { chronosModel } from "@/lib/chronos/model";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Chat } from "./chat";

/** Server actions on this page (askChronos) may run this long: the AI gets 40 s, then the built-in answer. */
export const maxDuration = 60;

export default async function ChronosPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const { lang, t } = await getI18n();
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active" || biz.economicModel !== "capacity_service") {
    const error = !biz || biz.status !== "active" ? "no_business" : "not_cafe";
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.chronos.errors[error]}</p>
        <Link href={error === "no_business" ? "/onboarding" : "/profile"} className={buttonClass("primary")}>
          {error === "no_business" ? t.landing.cta : t.landing.ctaContinue}
        </Link>
      </Card>
    );
  }
  const model = chronosModel();
  return <Chat t={t} lang={lang} mode={model.kind} modelLabel={model.label} currency={biz.currency} initialQuestion={typeof q === "string" ? q.slice(0, 500) : ""} />;
}
