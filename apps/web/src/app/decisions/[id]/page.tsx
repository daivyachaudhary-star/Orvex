import { notFound, redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { todayIn } from "@/lib/decisions/record";
import { makeFmt } from "@/lib/simulate/fmt";
import { CheckIn } from "./check-in";
import { DecisionDetail } from "./detail";

export default async function DecisionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const [{ id }, { new: isNew }] = await Promise.all([params, searchParams]);
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  if (!biz) redirect("/onboarding");
  const d = await store.getDecision(biz.id, id);
  if (!d) notFound();
  const { lang, t } = await getI18n();
  const today = todayIn(biz.timezone);
  const vat = (await store.currentFacts(biz.id)).find((x) => x.key === "vat_rate")?.value;
  const vatRate = typeof vat === "number" ? vat : 0;
  return (
    <DecisionDetail
      t={t}
      lang={lang}
      d={d}
      currency={biz.currency}
      today={today}
      isNew={Boolean(isNew)}
      backHref="/decisions"
      checkIn={
        <CheckIn
          t={t}
          lang={lang}
          decisionId={d.id}
          startsOn={d.startsOn}
          checkInOn={d.checkInOn}
          todayDate={today}
          vatLabel={makeFmt(lang, biz.currency).pct(vatRate)}
          currency={biz.currency}
          previous={d.outcome}
        />
      }
    />
  );
}

