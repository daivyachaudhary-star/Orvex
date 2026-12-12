import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, CheckCircle2, ChevronRight, Clock } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n";
import { getStore } from "@/lib/store";
import { compareOutcome, daysUntil } from "@/lib/decisions/compare";
import { todayIn } from "@/lib/decisions/record";
import { describeChange } from "@/lib/simulate/describe";
import { makeFmt } from "@/lib/simulate/fmt";
import { Card, HeroCard } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { longDate } from "@/lib/dates";

export default async function DecisionsPage() {
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  const { lang, t } = await getI18n();
  const s = t.decisions.list;
  if (!biz || biz.status !== "active") {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.profile.noBusiness}</p>
        <Link href="/onboarding" className={buttonClass("primary")}>{t.landing.cta}</Link>
      </Card>
    );
  }
  const decisions = await store.listDecisions(biz.id);
  const today = todayIn(biz.timezone);
  const f = makeFmt(lang, biz.currency);

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.eyebrow}</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{s.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
      </HeroCard>

      {decisions.length === 0 ? (
        <Card className="text-center">
          <p className="mb-4 text-muted-foreground">{s.empty}</p>
          <Link href="/simulate" className={buttonClass("primary")}>{s.emptyCta}</Link>
        </Card>
      ) : (
        <ul className="grid gap-3">
          {decisions.map((d) => {
            const due = !d.outcome && daysUntil(today, d.checkInOn) <= 0;
            const started = d.startsOn <= today;
            const profit = d.prediction.metrics.operatingProfit?.delta;
            const cmp = d.outcome ? compareOutcome(d, d.outcome) : null;
            return (
              <li key={d.id}>
                <Link href={`/decisions/${d.id}`} className="group block">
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
      )}
      {decisions.length > 0 && (
        <div>
          <Link href="/simulate" className={buttonClass("ghost")}>{s.newCta}</Link>
        </div>
      )}
    </div>
  );
}
