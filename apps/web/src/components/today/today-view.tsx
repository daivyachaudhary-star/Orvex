import Link from "next/link";
import { Suspense } from "react";
import { ArrowUpRight, CalendarClock, CheckCircle2, ChefHat, ClipboardList, FlaskConical, History, Sparkles, Target } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import type { TodayData } from "@/lib/today/build";
import type { Idea } from "@/lib/today/ideas";
import type { ScenarioDraft } from "@/lib/simulate/scenario";
import { makeFmt, type Fmt } from "@/lib/simulate/fmt";
import { dayLabel } from "@/lib/sales/labels";
import { weekdayOf } from "@/lib/sales/day";
import { longDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { Card, HeroCard } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { ActivityList } from "@/components/activity/activity-list";

/** Where the screen's links go: the owner's own pages, or the demo café's. null hides the link. */
export interface TodayLinks {
  decision: (id: string) => string;
  decisions: string;
  tryDraft: (draft: ScenarioDraft, name: string) => string;
  tryBase: string;
  activity: string;
  sales: string | null;
  menu: string | null;
  chronos: string | null;
  profile: string | null;
}

const pctAbs = (f: Fmt, x: number) => f.pct(Math.abs(x));
/** A chance from a few hundred simulated weeks is never certain: show 99% at most, 1% at least. */
const chance = (f: Fmt, x: number) => f.pct(Math.min(0.99, Math.max(0.01, x)));
/** Weekday names start with a capital in English only. */
const wdName = (t: Dict, lang: Lang, day: string) => {
  const w = t.sales.weekdaysLong[weekdayOf(day)]!;
  return lang === "en" ? w : w.toLowerCase();
};

/**
 * The owner's day on one screen. Reads only: every button leads to the page where a change is made and
 * confirmed. Every number carries its source label.
 */
export function TodayView({ t, lang, data, links, ideas }: { t: Dict; lang: Lang; data: TodayData; links: TodayLinks; ideas: Promise<Idea[]> }) {
  const s = t.today;
  const f = makeFmt(lang, data.business.currency);
  return (
    <div className="grid gap-4">
      <HeroCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{fill(s.eyebrow, { date: longDate(lang, data.today) })}</p>
            <h1 className="mt-2 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[38px]">{fill(s.title, { name: data.business.name })}</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {links.chronos && (
              <Link href={links.chronos} className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--hero-ink)] px-4 text-[14px] font-bold text-accent-deep hover:bg-white">
                <Sparkles className="h-4 w-4" aria-hidden /> {s.chronos.ask}
              </Link>
            )}
            {links.profile && (
              <Link href={links.profile} className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-bold text-[var(--hero-ink)] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--hero-ink)_45%,transparent)] hover:bg-white/10">
                {s.profileLink}
              </Link>
            )}
          </div>
        </div>
        <section aria-labelledby="chronos-note" className="mt-6 rounded-[18px] bg-white/[0.07] p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08)] sm:p-5">
          <h2 id="chronos-note" className="flex items-center gap-2 text-[15px] font-extrabold">
            <span className="h-6 w-6 shrink-0 rounded-full bg-[image:var(--orb)]" aria-hidden /> {s.chronos.title}
          </h2>
          <Suspense fallback={<p className="mt-3 animate-pulse text-[14px] text-[var(--hero-muted)]">{s.chronos.thinking}</p>}>
            <ChronosNote t={t} lang={lang} data={data} links={links} ideas={ideas} />
          </Suspense>
          <p className="mt-3 text-[12px] text-[var(--hero-faint)]">{s.chronos.builtin}</p>
        </section>
      </HeroCard>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <PredictedVsActual t={t} lang={lang} f={f} data={data} links={links} />
        <DueCard t={t} lang={lang} data={data} links={links} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <SalesCard t={t} lang={lang} f={f} data={data} links={links} />
        <TomorrowCard t={t} data={data} />
        <SimsCard t={t} f={f} data={data} links={links} />
      </div>

      <Card>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><History className="h-4.5 w-4.5" aria-hidden /> {s.activity.title}</h2>
          {data.activity.events.length > 0 && <Link href={links.activity} className={buttonClass("link")}>{s.activity.all}</Link>}
        </div>
        {!data.activity.available ? (
          <p className="text-[14px] text-muted-foreground">{t.activity.off}</p>
        ) : data.activity.events.length === 0 ? (
          <p className="text-[14px] text-muted-foreground">{t.activity.empty}</p>
        ) : (
          <ActivityList t={t} lang={lang} currency={data.business.currency} events={data.activity.events} />
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ CHRONOS note

async function ChronosNote({ t, lang, data, links, ideas }: { t: Dict; lang: Lang; data: TodayData; links: TodayLinks; ideas: Promise<Idea[]> }) {
  const c = t.today.chronos;
  const f = makeFmt(lang, data.business.currency);
  const best = (await ideas.catch(() => [] as Idea[]))[0];
  const lines: Array<{ text: string; source: "user_provided" | "verified" | "simulated" | "estimate"; href?: string; cta?: string }> = [];

  const due = data.decisions.due.length;
  if (due > 0) lines.push({ text: due === 1 ? c.dueOne : fill(c.dueMany, { n: due }), source: "user_provided", href: links.decision(data.decisions.due[0]!.id), cta: t.today.due.cta });

  const sl = data.sales;
  if (sl.day && sl.usualUnits && sl.usualUnits > 0) {
    const change = sl.units / sl.usualUnits - 1;
    const day = dayLabel(t, lang, sl.day, data.today);
    const values = { day: day.charAt(0).toUpperCase() + day.slice(1), weekday: wdName(t, lang, sl.day), p: pctAbs(f, change) };
    lines.push({ text: fill(Math.abs(change) < 0.05 ? c.salesSame : change > 0 ? c.salesUp : c.salesDown, values), source: sl.source });
  }
  if (sl.wasteRate !== null && sl.wasteRate >= 0.15) lines.push({ text: fill(c.waste, { p: f.pct(sl.wasteRate) }), source: sl.source });

  const first = data.tomorrow.items[0];
  if (first) lines.push({ text: fill(c.tomorrow, { low: first.low, high: first.high, name: first.name }), source: "estimate" });

  if (best && best.profit.p50 > 0 && best.profit.chanceUp >= 0.5) {
    const idea = fill(t.simulate.presets[best.id as keyof typeof t.simulate.presets] ?? best.id, best.values);
    lines.push({ text: fill(c.idea, { idea, p50: f.money(best.profit.p50, true), chance: chance(f, best.profit.chanceUp) }), source: "simulated", href: links.tryDraft(best.draft, idea), cta: c.openIdea });
  } else if (best) {
    lines.push({ text: c.noIdea, source: "simulated" });
  }

  if (lines.length === 0) return <p className="mt-3 text-[14.5px] text-[var(--hero-muted)]">{c.empty}</p>;
  return (
    <ul className="mt-3 grid gap-2.5">
      {lines.map((l, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[14.5px] font-semibold leading-snug">
          {l.source === "estimate" ? (
            <span className="inline-flex h-5 items-center rounded-full bg-[var(--src-default-bg)] px-2 text-[11px] font-bold text-[var(--src-default)]">{t.sales.insights.estimate}</span>
          ) : (
            <SourceBadge source={l.source} t={t} className="h-5 px-2 text-[11px]" />
          )}
          <span className="min-w-0">{l.text}</span>
          {l.href && l.cta && (
            <Link href={l.href} className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--hero-ink)] underline underline-offset-[3px] hover:opacity-80">
              {l.cta} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ predicted vs actual

function PredictedVsActual({ t, lang, f, data, links }: { t: Dict; lang: Lang; f: Fmt; data: TodayData; links: TodayLinks }) {
  const s = t.today.pva;
  const checked = data.decisions.checked;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><Target className="h-4.5 w-4.5" aria-hidden /> {s.title}</h2>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">{s.subtitle}</p>
        </div>
      </div>
      {checked.length === 0 ? (
        <p className="mt-4 text-[14px] text-muted-foreground">{s.empty}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {checked.map((d) => (
            <li key={d.id} className="rounded-[16px] bg-muted p-4 shadow-[inset_0_0_0_1px_var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={links.decision(d.id)} className="text-[15.5px] font-extrabold hover:underline underline-offset-[3px]">{d.title}</Link>
                {d.recordedAt && <span className="text-[12px] text-muted-foreground">{fill(s.checkedOn, { date: longDate(lang, d.recordedAt.slice(0, 10)) })}</span>}
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-[13.5px] font-bold text-[var(--src-verified)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> {fill(s.inside, { inside: d.inside, total: d.total })}
              </p>
              {d.revenue && <RangeLine t={t} f={f} r={d.revenue} label={fill(s.revenue, { actual: f.money(d.revenue.actual), predicted: f.money(d.revenue.predicted), low: f.money(d.revenue.low), high: f.money(d.revenue.high) })} />}
              {d.predicted && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
                  <SourceBadge source="simulated" t={t} className="h-5 px-2 text-[11px]" /> {fill(s.predicted, { p50: f.money(d.predicted.p50, true) })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The simulated range as a bar, the likely value as a tick and the real number as a dot. */
function RangeLine({ t, r, label }: { t: Dict; f: Fmt; r: { actual: number; predicted: number; low: number; high: number }; label: string }) {
  const lo = Math.min(r.low, r.actual) * 0.97;
  const hi = Math.max(r.high, r.actual) * 1.03;
  const x = (v: number) => `${hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50}%`;
  const inside = r.actual >= r.low && r.actual <= r.high;
  return (
    <div className="mt-3">
      <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
        <SourceBadge source="user_provided" t={t} className="h-5 px-2 text-[11px]" /> {label}
      </p>
      <div className="relative mt-2.5 h-3 rounded-full bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]" aria-hidden>
        <div className="absolute inset-y-0 rounded-full bg-[var(--src-simulated-bg)] shadow-[inset_0_0_0_1px_var(--src-simulated)]" style={{ left: x(r.low), right: `calc(100% - ${x(r.high)})` }} />
        <div className="absolute -top-0.5 h-4 w-0.5 rounded bg-[var(--src-simulated)]" style={{ left: x(r.predicted) }} />
        <div className={cn("absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--card-solid)]", inside ? "bg-[var(--src-verified)]" : "bg-[var(--src-default)]")} style={{ left: x(r.actual) }} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ check-ins

function DueCard({ t, lang, data, links }: { t: Dict; lang: Lang; data: TodayData; links: TodayLinks }) {
  const s = t.today.due;
  const dd = data.decisions;
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><CalendarClock className="h-4.5 w-4.5" aria-hidden /> {s.title}</h2>
      {dd.total === 0 ? (
        <>
          <p className="mt-3 text-[14px] text-muted-foreground">{s.empty}</p>
          <Link href={links.tryBase} className={cn(buttonClass("primary"), "mt-4")}>{s.emptyCta}</Link>
        </>
      ) : (
        <>
          {dd.due.length === 0 ? (
            <p className="mt-3 text-[14px] text-muted-foreground">{s.none}</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {dd.due.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-[var(--src-default-bg)] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-extrabold">{d.title}</p>
                    <p className="text-[12.5px] font-semibold text-[var(--src-default)]">{fill(s.item, { date: longDate(lang, d.checkInOn) })}</p>
                  </div>
                  <Link href={links.decision(d.id)} className={buttonClass("primary", "h-9 px-4 text-[13px]")}>{s.cta}</Link>
                </li>
              ))}
            </ul>
          )}
          {dd.next && <p className="mt-3 text-[13.5px] text-muted-foreground">{fill(s.next, { title: dd.next.title, date: longDate(lang, dd.next.checkInOn) })}</p>}
          <Link href={links.decisions} className={cn(buttonClass("link"), "mt-3 inline-block")}>{s.all}</Link>
        </>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ sales, tomorrow, simulations

function SalesCard({ t, lang, f, data, links }: { t: Dict; lang: Lang; f: Fmt; data: TodayData; links: TodayLinks }) {
  const s = t.today.sales;
  const sl = data.sales;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><ClipboardList className="h-4.5 w-4.5" aria-hidden /> {s.title}</h2>
        {sl.day && <SourceBadge source={sl.source} t={t} />}
      </div>
      {!sl.hasMenu ? (
        <>
          <p className="mt-3 text-[14px] text-muted-foreground">{s.noMenu}</p>
          {links.menu && <Link href={links.menu} className={cn(buttonClass("primary"), "mt-4")}><ChefHat className="h-4 w-4" aria-hidden />{s.noMenuCta}</Link>}
        </>
      ) : !sl.day ? (
        <>
          <p className="mt-3 text-[14px] text-muted-foreground">{s.none}</p>
          {links.sales && <Link href={`${links.sales}/entry`} className={cn(buttonClass("primary"), "mt-4")}>{s.noneCta}</Link>}
        </>
      ) : (
        <>
          <p className="mt-2 text-[13px] font-bold capitalize text-muted-foreground">{dayLabel(t, lang, sl.day, data.today)}</p>
          <p className="text-[30px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums">{fill(s.units, { n: f.num(sl.units) })}</p>
          <ul className="mt-2 grid gap-1 text-[13.5px]">
            {sl.revenue !== null && <li className="font-semibold">{fill(sl.revenueComplete ? s.revenue : s.revenuePartial, { v: f.money(sl.revenue) })}</li>}
            {sl.usualUnits !== null && (
              <li className="text-muted-foreground">
                {fill(s.vsUsual, { p: f.pct(sl.units / sl.usualUnits - 1, true), weekday: wdName(t, lang, sl.day) })}
              </li>
            )}
            {sl.unsold !== null && sl.wasteRate !== null && <li className="text-muted-foreground">{fill(s.leftovers, { n: f.num(sl.unsold), p: f.pct(sl.wasteRate) })}</li>}
            {sl.top && <li className="text-muted-foreground">{fill(s.top, { name: sl.top.name, n: f.num(sl.top.sold) })}</li>}
          </ul>
          {links.sales && <Link href={links.sales} className={cn(buttonClass("link"), "mt-3 inline-block")}>{s.tracker}</Link>}
        </>
      )}
    </Card>
  );
}

function TomorrowCard({ t, data }: { t: Dict; data: TodayData }) {
  const s = t.today.tomorrow;
  const tm = data.tomorrow;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><ChefHat className="h-4.5 w-4.5" aria-hidden /> {s.title}</h2>
        {tm.items.length > 0 && <span className="rounded-full bg-[var(--src-default-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--src-default)]">{t.sales.insights.estimate}</span>}
      </div>
      {!data.sales.hasMenu ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{t.today.sales.noMenu}</p>
      ) : tm.needDays > 0 ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{fill(s.need, { n: tm.needDays })}</p>
      ) : tm.items.length === 0 ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{s.none}</p>
      ) : (
        <ul className="mt-3 grid gap-1.5">
          {tm.items.map((i) => (
            <li key={i.name} className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="font-semibold">{i.name}</span>
              <span className="font-extrabold tabular-nums">{i.low === i.high ? i.low : `${i.low}–${i.high}`}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SimsCard({ t, f, data, links }: { t: Dict; f: Fmt; data: TodayData; links: TodayLinks }) {
  const s = t.today.sims;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold"><FlaskConical className="h-4.5 w-4.5" aria-hidden /> {s.title}</h2>
        {data.sims.length > 0 && <SourceBadge source="simulated" t={t} />}
      </div>
      {!data.activity.available ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{s.off}</p>
      ) : data.sims.length === 0 ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{s.empty}</p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {data.sims.map((x) => (
            <li key={x.id} className="min-w-0">
              <Link href={links.tryDraft(x.draft, x.name)} className="block truncate text-[14.5px] font-bold hover:underline underline-offset-[3px]" title={s.reopen}>{x.name}</Link>
              {x.profit && <p className="text-[12.5px] text-muted-foreground tabular-nums">{fill(s.line, { p50: f.money(x.profit.p50, true), chance: chance(f, x.profit.chanceUp) })}</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
