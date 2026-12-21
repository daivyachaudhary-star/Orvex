import { getI18n } from "@/i18n/server";
import { demoCafe } from "@/lib/demo/cafe";
import { HeroCard } from "@/components/ui/card";
import { DecisionList } from "@/components/decisions/decision-list";
import { sampleToday } from "../links";

export default async function SampleDecisionsPage() {
  const { lang, t } = await getI18n();
  const today = sampleToday();
  const demo = demoCafe(today, t);
  const s = t.decisions.list;
  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.eyebrow}</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{s.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
      </HeroCard>
      <DecisionList t={t} lang={lang} currency={demo.data.business.currency} today={today} decisions={demo.decisions} href={(id) => `/sample/decisions/${id}`} />
    </div>
  );
}
