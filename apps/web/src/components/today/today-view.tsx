import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, ChefHat, FlaskConical, History, Sparkles, Target, Trophy, Wallet, type LucideIcon } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import type { TodayData } from "@/lib/today/build";
import type { Idea } from "@/lib/today/ideas";
import type { ScenarioDraft } from "@/lib/simulate/scenario";
import { makeFmt, type Fmt } from "@/lib/simulate/fmt";
import { dayLabel } from "@/lib/sales/labels";
import { weekdayOf } from "@/lib/sales/day";
import { longDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { ACTIVITY_ICON, activityText, when } from "@/components/activity/activity-list";
import type { ActivityEvent } from "@/lib/activity/types";
import { SalesTrend } from "./sales-trend";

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
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-1 pt-1">
        <div className="min-w-0">
          <p className="text-[14.5px] text-muted-foreground">{fill(s.look.welcome, { name: data.business.name })}</p>
          <h1 className="text-[32px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[38px]">{s.look.heading}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <time dateTime={data.today} className="mr-1 text-[14px] font-semibold capitalize text-muted-foreground">{longDate(lang, data.today)}</time>
          {links.chronos && (
            <Link href={links.chronos} className={buttonClass("primary", "h-10 px-4 text-[13.5px]")}>
              <Sparkles className="h-4 w-4" aria-hidden /> {s.chronos.ask}
            </Link>
          )}
          {links.profile && <Link href={links.profile} className={buttonClass("ghost", "h-10 px-4 text-[13.5px]")}>{s.profileLink}</Link>}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.85fr)]">
        <BalanceCard t={t} lang={lang} f={f} data={data} links={links} />
        <Card>
          <SalesTrend t={t} lang={lang} currency={data.business.currency} trend={data.trend} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <ActivityCard t={t} lang={lang} f={f} data={data} links={links} />
        <CheckinsCard t={t} lang={lang} data={data} links={links} />
      </div>

      <Card>
        <section aria-labelledby="chronos-note">
          <h2 id="chronos-note" className="flex items-center gap-2 text-[17px] font-extrabold">
            <span className="h-6 w-6 shrink-0 rounded-full bg-[image:var(--orb)]" aria-hidden /> {s.chronos.title}
          </h2>
          <Suspense fallback={<p className="mt-3 animate-pulse text-[14px] text-muted-foreground">{s.chronos.thinking}</p>}>
            <ChronosNote t={t} lang={lang} data={data} links={links} ideas={ideas} />
          </Suspense>
          <p className="mt-3 text-[12px] text-muted-foreground">{s.chronos.builtin}</p>
        </section>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <PredictedVsActual t={t} lang={lang} f={f} data={data} links={links} />
        <TomorrowCard t={t} data={data} />
        <SimsCard t={t} f={f} data={data} links={links} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ latest sales, as the big "balance" card

function BalanceCard({ t, lang, f, data, links }: { t: Dict; lang: Lang; f: Fmt; data: TodayData; links: TodayLinks }) {
  const s = t.today.sales;
  const l = t.today.look;
  const sl = data.sales;
  const change = sl.day && sl.usualUnits ? sl.units / sl.usualUnits - 1 : null;
  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[14px] font-semibold text-muted-foreground">{sl.day ? fill(l.salesOn, { day: dayLabel(t, lang, sl.day, data.today) }) : s.title}</p>
        {sl.day ? <SourceBadge source={sl.source} t={t} className="h-6 px-2 text-[11px]" /> : <Wallet className="h-5 w-5 text-muted-foreground" aria-hidden />}
      </div>
      {!sl.hasMenu ? (
        <div className="mt-4 grid justify-items-start gap-3">
          <p className="text-[14px] text-muted-foreground">{s.noMenu}</p>
          {links.menu && <Link href={links.menu} className={buttonClass("primary")}><ChefHat className="h-4 w-4" aria-hidden />{s.noMenuCta}</Link>}
        </div>
      ) : !sl.day ? (
        <div className="mt-4 grid justify-items-start gap-3">
          <p className="text-[14px] text-muted-foreground">{s.none}</p>
          {links.sales && <Link href={`${links.sales}/entry`} className={buttonClass("primary")}>{s.noneCta}</Link>}
        </div>
      ) : (
        <>
          <p className="mt-3 text-[40px] font-extrabold leading-none tracking-[-0.035em] tabular-nums sm:text-[44px]">
            {sl.revenue !== null ? f.money(sl.revenue) : f.num(sl.units)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
            {change !== null ? (
              <>
                <span className={cn("rounded-md px-1.5 py-0.5 text-[12.5px] font-bold tabular-nums", Math.abs(change) < 0.05 ? "bg-muted" : change > 0 ? "bg-[#d9f2e2] text-[#14532d]" : "bg-[#fbe0de] text-[#8f1d1d]")}>{f.pct(change, true)}</span>
                <span className="text-muted-foreground">{fill(s.vsUsual, { p: "", weekday: wdName(t, lang, sl.day) }).trim()}</span>
              </>
            ) : (
              <span className="text-muted-foreground">{fill(l.noUsual, { weekday: wdName(t, lang, sl.day) })}</span>
            )}
          </div>
          <ul className="mt-3 grid gap-0.5 text-[13px] text-muted-foreground">
            {sl.revenue !== null && <li>{fill(l.itemsSold, { n: f.num(sl.units) })}{!sl.revenueComplete && ` · ${fill(s.revenuePartial, { v: f.money(sl.revenue) })}`}</li>}
            {sl.unsold !== null && sl.wasteRate !== null && <li>{fill(s.leftovers, { n: f.num(sl.unsold), p: f.pct(sl.wasteRate) })}</li>}
          </ul>
        </>
      )}
      <div className="mt-auto pt-5">
        {sl.top &&
          (() => {
            const row = (
              <>
                <Tile Icon={Trophy} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold">{l.bestSeller}</span>
                  <span className="block truncate text-[12.5px] text-muted-foreground">{fill(l.bestLine, { name: sl.top.name, n: f.num(sl.top.sold) })}</span>
                </span>
              </>
            );
            return links.sales ? (
              <Link href={links.sales} className="group flex items-center gap-3 rounded-[14px] p-1 hover:bg-muted/60">
                {row}
                <span className="grid h-10 w-10 place-items-center rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border)] group-hover:bg-card" aria-label={s.tracker}>
                  <ArrowUpRight className="h-4.5 w-4.5" aria-hidden />
                </span>
              </Link>
            ) : (
              <div className="flex items-center gap-3 p-1">{row}</div>
            );
          })()}
      </div>
    </Card>
  );
}

function Tile({ Icon }: { Icon: LucideIcon }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-muted shadow-[inset_0_0_0_1px_var(--border)]">
      <Icon className="h-4.5 w-4.5" aria-hidden />
    </span>
  );
}

// ------------------------------------------------------------------ recent activity, with icon tiles and amounts

function ActivityCard({ t, lang, f, data, links }: { t: Dict; lang: Lang; f: Fmt; data: TodayData; links: TodayLinks }) {
  const s = t.today;
  const events = data.activity.events.slice(0, 5);
  const amount = (e: ActivityEvent): string | null => {
    const d = e.detail;
    if (d.kind === "simulation_run" || d.kind === "decision_recorded") return d.profit ? `${f.money(d.profit.p50, true)}` : null;
    if (d.kind === "price_changed") return d.to != null ? f.money(d.to) : null;
    if (d.kind === "check_in_recorded") return `${d.inside}/${d.total}`;
    return null;
  };
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-extrabold">{s.activity.title}</h2>
        {events.length > 0 && (
          <Link href={links.activity} className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-muted-foreground hover:text-foreground">
            {s.activity.all} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
      </div>
      {!data.activity.available ? (
        <p className="text-[14px] text-muted-foreground">{t.activity.off}</p>
      ) : events.length === 0 ? (
        <p className="text-[14px] text-muted-foreground">{t.activity.empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {events.map((e) => {
            const a = amount(e);
            return (
              <li key={e.id} className="flex items-center gap-3 py-3">
                <Tile Icon={ACTIVITY_ICON[e.kind] ?? History} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold leading-snug">{activityText(t, lang, data.business.currency, e)}</p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    <time dateTime={e.createdAt}>{when(lang, e.createdAt)}</time>
                    {e.actor === "chronos" && <span className="ml-2 font-bold text-accent-ink">{t.activity.byChronos}</span>}
                  </p>
                </div>
                {a && (
                  <span className="shrink-0 text-right">
                    <span className="block text-[14.5px] font-bold tabular-nums">{a}</span>
                    {(e.detail.kind === "simulation_run" || e.detail.kind === "decision_recorded") && <span className="block text-[11px] text-muted-foreground">{t.sources.simulated}</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ check-ins as progress bars

function CheckinsCard({ t, lang, data, links }: { t: Dict; lang: Lang; data: TodayData; links: TodayLinks }) {
  const s = t.today.due;
  const l = t.today.look;
  const dd = data.decisions;
  const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-extrabold">{l.checkinsTitle}</h2>
        {dd.open.length > 0 && <span className="text-[13px] font-semibold text-muted-foreground">{fill(l.openCount, { n: dd.open.length })}</span>}
      </div>
      {dd.total === 0 ? (
        <div className="mt-3 grid justify-items-start gap-3">
          <p className="text-[14px] text-muted-foreground">{s.empty}</p>
          <Link href={links.tryBase} className={buttonClass("primary")}>{s.emptyCta}</Link>
        </div>
      ) : dd.open.length === 0 ? (
        <p className="mt-3 text-[14px] text-muted-foreground">{s.none}</p>
      ) : (
        <ul className="mt-4 grid gap-5">
          {dd.open.map((d) => {
            const total = Math.max(1, span(d.startsOn, d.checkInOn));
            const done = Math.min(total, Math.max(0, span(d.startsOn, data.today)));
            const due = d.checkInOn <= data.today;
            return (
              <li key={d.id}>
                <div className="flex items-center gap-3">
                  <Tile Icon={due ? CalendarClock : Target} />
                  <Link href={links.decision(d.id)} className="min-w-0 flex-1 truncate text-[14.5px] font-bold hover:underline underline-offset-[3px]">{d.title}</Link>
                  <span className={cn("shrink-0 text-[12.5px] font-semibold", due ? "text-[var(--src-default)]" : "text-muted-foreground")}>{due ? l.dueNow : `${Math.round((done / total) * 100)}%`}</span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--foreground)_10%,transparent)]" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={d.title}>
                  <div className={cn("h-full rounded-full", due ? "bg-[var(--src-default)]" : "bg-foreground")} style={{ width: `${(done / total) * 100}%` }} />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
                  <span>{fill(l.dayOf, { n: done, total })}</span>
                  {due ? (
                    <Link href={links.decision(d.id)} className="font-bold text-foreground underline underline-offset-[3px]">{s.cta}</Link>
                  ) : (
                    <span>{fill(l.checkInOn, { date: longDate(lang, d.checkInOn) })}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {dd.total > 0 && <Link href={links.decisions} className={cn(buttonClass("link"), "mt-4 inline-block")}>{s.all}</Link>}
    </Card>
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

  if (lines.length === 0) return <p className="mt-3 text-[14.5px] text-muted-foreground">{c.empty}</p>;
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
            <Link href={l.href} className="inline-flex items-center gap-1 text-[13px] font-bold text-foreground underline underline-offset-[3px] hover:opacity-80">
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



// ------------------------------------------------------------------ sales, tomorrow, simulations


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
