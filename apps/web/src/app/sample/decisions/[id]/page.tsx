import { notFound } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { demoCafe } from "@/lib/demo/cafe";
import { Card } from "@/components/ui/card";
import { DecisionDetail } from "../../../decisions/[id]/detail";
import { sampleToday } from "../../links";

export default async function SampleDecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { lang, t } = await getI18n();
  const today = sampleToday();
  const demo = demoCafe(today, t);
  const d = demo.decisions.find((x) => x.id === id);
  if (!d) notFound();
  return (
    <DecisionDetail
      t={t}
      lang={lang}
      d={d}
      currency={demo.data.business.currency}
      today={today}
      isNew={false}
      backHref="/sample/decisions"
      checkIn={d.outcome ? null : <Card><p className="text-[14px] text-muted-foreground">{t.demo.checkInNote}</p></Card>}
    />
  );
}
