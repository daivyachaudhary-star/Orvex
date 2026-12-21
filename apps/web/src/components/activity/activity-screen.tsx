import { fill, type Dict, type Lang } from "@/i18n";
import type { ActivityEvent } from "@/lib/activity/types";
import { Card, HeroCard } from "@/components/ui/card";
import { ActivityList } from "./activity-list";

export function ActivityScreen({ t, lang, currency, events, available, limit }: { t: Dict; lang: Lang; currency: string; events: ActivityEvent[]; available: boolean; limit: number }) {
  const s = t.activity;
  return (
    <div className="grid gap-4">
      <HeroCard>
        <h1 className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{s.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
      </HeroCard>
      <Card>
        {!available ? <p className="text-muted-foreground">{s.off}</p> : events.length === 0 ? <p className="text-muted-foreground">{s.empty}</p> : <ActivityList t={t} lang={lang} currency={currency} events={events} />}
        {events.length >= limit && <p className="mt-3 text-[12.5px] text-muted-foreground">{fill(s.shown, { n: limit })}</p>}
      </Card>
    </div>
  );
}
