import Link from "next/link";
import { CalendarClock, CheckCircle2, ChevronRight, Clock } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import { compareOutcome, daysUntil } from "@/lib/decisions/compare";
import type { Decision } from "@/lib/decisions/types";
import { describeChange } from "@/lib/simulate/describe";
import { makeFmt } from "@/lib/simulate/fmt";
import { Card } from "@/components/ui/card";
import { SourceBadge } from "@/components/ui/source-badge";
import { longDate } from "@/lib/dates";

/** The decision log as a list: the owner's own, or the demo café's sample history. */
export function DecisionList({ t, lang, currency, today, decisions, href }: { t: Dict; lang: Lang; currency: string; today: string; decisions: Decision[]; href: (id: string) => string }) {
  const s = t.decisions.list;
  const f = makeFmt(lang, currency);
  return (
    <ul className="grid gap-3">
      {decisions.map((d) => {
        const due = !d.outcome && daysUntil(today, d.checkInOn) <= 0;
        const started = d.startsOn <= today;
        const profit = d.prediction.metrics.operatingProfit?.delta;
        const cmp = d.outcome ? compareOutcome(d, d.outcome) : null;
        return (
          <li key={d.id}>
            <Link href={href(d.id)} className="group block">
              <Card className="grid gap-3 transition-shadow group-hover:shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16.5px] font-extrabold">{d.title}</h2>
                    {due && <span className="rounded-full bg-[var(--src-default-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--src-default)]">{s.due}</span>}
                  </div>
                  <p className="mt-0.5 text-[13.5px] text-muted-foreground">{d.scenario.draft.changes.map((c) => describeChange(t, c)).join(" · ")}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] font-semibold">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <CalendarClock className="h-4 w-4" aria-hidden />
                      {fill(started ? s.started : s.starts, { date: longDate(lang, d.startsOn) })}
                    </span>
                    {profit && (
                      <span className="flex items-center gap-1.5">
                        <SourceBadge source="simulated" t={t} />
                        {fill(s.predicted, { p50: f.money(profit.p50, true) })}
                      </span>
                    )}
                    {cmp ? (
                      <span className="flex items-center gap-1.5 text-[var(--src-verified)]">
                        <CheckCircle2 className="h-4 w-4" aria-hidden />
                        {fill(s.checked, { inside: cmp.inside, total: cmp.checks.length })}
                      </span>
                    ) : (
                      !due && (
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Clock className="h-4 w-4" aria-hidden />
                          {fill(s.dueIn, { date: longDate(lang, d.checkInOn), n: daysUntil(today, d.checkInOn) })}
                        </span>
                      )
                    )}
                  </div>
                </div>
                <ChevronRight className="hidden h-5 w-5 text-muted-foreground sm:block" aria-hidden />
              </Card>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
