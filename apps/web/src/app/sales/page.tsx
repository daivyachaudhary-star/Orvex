import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, CalendarDays, ChefHat, ClipboardList, Clock, FileUp, Gauge, Info, ListPlus, MousePointerClick, Package, Sparkles } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { fill, type Dict, type Lang } from "@/i18n";
import { getStore } from "@/lib/store";
import { isDemoMode } from "@/lib/supabase/config";
import { makeFormatter } from "@/lib/format";
import { computeInsights, loadSalesSetup } from "@/lib/sales/insights";
import { buildBoard, costBasis, itemMargin, MIN_PERF_DAYS, RECENT_DAYS, type NoteKind } from "@/lib/sales/board";
import { addDays, isDay, weekdayOf } from "@/lib/sales/day";
import { dayLabel, formatDay } from "@/lib/sales/labels";
import { getEntryMode } from "@/lib/sales/mode";
import { Card } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { ModePicker } from "./mode-picker";
import { DeleteAllSales } from "./delete-all";
import { loadSampleAction } from "./actions";

/** Weekday names start with a capital in English only. */
const wdInline = (t: Dict, lang: Lang, wd: number) => {
  const w = t.sales.weekdaysLong[wd]!;
  return lang === "en" ? w : w.toLowerCase();
};

/*
 * Layout after Love's reference (2026-12-21): a row of four KPI cards (dark, white, two greys) with small
 * charts and "vs before" chips, one dark performance card with a gauge, then a bar chart with an average
 * line. Our own code; every number comes from the owner's records, and a missing day is never a zero.
 */
export default async function SalesPage({ searchParams }: { searchParams: Promise<{ for?: string; saved?: string; sample?: string; deleted?: string; taps?: string }> }) {
  const store = getStore();
  const s = await loadSalesSetup(store);
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { lang, t } = await getI18n();
  const sp = await searchParams;
  const tomorrow = addDays(s.today, 1);
  const forDay = isDay(sp.for) && sp.for > s.today && sp.for <= addDays(s.today, 7) ? sp.for : tomorrow;
  const [mode, { insights, fromTill, rows }, facts] = await Promise.all([
    getEntryMode(store, s.business.id),
    computeInsights(store, s.business, s.menu, s.today, forDay),
    store.currentFacts(s.business.id),
  ]);
  // Every recorded day, for the "Delete all recorded sales" panel (what it would remove).
  const allSales = await store.sales(s.business.id, "2000-01-01", s.today);
  const allDays = [...new Set(allSales.map((r) => r.day))].sort();
  const basis = costBasis(facts);
  const unpriced = s.menu.filter((o) => o.unitPrice == null || o.unitPrice <= 0);
  const estimated = s.menu.some((o) => itemMargin(o, basis)?.costFrom === "estimate");
  const ins = t.sales.insights;
  const b = t.sales.board;
  const fmt = makeFormatter(t, lang, s.business.currency);
  const board = buildBoard(s.menu, rows, s.today, insights);
  const wdLong = t.sales.weekdaysLong[insights.forWeekday]!;
  const pct = (x: number | null) => (x === null ? "–" : `${fmt.num(x * 100)}%`);
  const source = fromTill ? "verified" : "user_provided";
  const noMenu = s.menu.length === 0;
  const { week, prevWeek, performance } = board;
  const last7 = [...board.recent].reverse();
  const firstMissing = board.recent.find((d) => !d.recorded)?.day;

  const primary = mode === "per_sale" ? { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick } : { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList };
  const secondary = mode === "per_sale" ? { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList } : { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick };

  const days14 = week.recordedDays + prevWeek.recordedDays;
  const waitPrev = fill(b.availPrev, { n: days14 });
  const rel = (cur: number | null, prev: number | null) => (cur !== null && prev ? cur / prev - 1 : null);
  const noteText = (n: NoteKind) => {
    switch (n.kind) {
      case "vsUsual":
        return fill(n.diff >= 0 ? b.noteUp : b.noteDown, { day: dayLabel(t, lang, n.day, s.today).replace(/^./, (c) => c.toUpperCase()), pct: pct(Math.abs(n.diff)), weekday: wdInline(t, lang, weekdayOf(n.day)) });
      case "highWaste":
        return fill(b.noteWaste, { name: n.name, pct: pct(n.rate) });
      case "soldOut":
        return fill(b.noteSoldOut, { name: n.name, n: n.days });
      case "missing":
        return fill(b.noteMissing, { n: n.n });
      case "bestDay":
        return fill(b.noteBest, { day: wdInline(t, lang, n.weekday) });
    }
  };

  const chartMax = Math.max(1, ...board.chart.map((d) => d.units), board.chartAvg ?? 0) * 1.1;
  const lastRecorded = [...board.chart].reverse().find((d) => d.recorded)?.day;
  const perfLabel = performance ? (Math.abs(performance.ratio - 1) < 0.03 ? b.perfSame : performance.ratio > 1 ? b.perfAhead : b.perfBehind) : null;
  const cols = { gridTemplateColumns: `repeat(${board.chart.length}, minmax(0, 1fr))` };

  return (
    <div className="grid gap-4">
      {/* ------------------------------------------------ header */}
      <header className="grid gap-3 px-1">
        <h1 className="text-[32px] font-extrabold tracking-[-0.03em] sm:text-[38px]">{b.dashTitle}</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-muted-foreground">
            <Clock className="h-4 w-4" aria-hidden />
            {fill(b.period, { from: formatDay(t, lang, addDays(s.today, -6)), to: formatDay(t, lang, s.today) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={secondary.href} className={buttonClass("ghost")}><secondary.Icon className="h-4 w-4" aria-hidden />{secondary.label}</Link>
            <Link href="/sales/import" className={buttonClass("ghost")}><FileUp className="h-4 w-4" aria-hidden />{t.sales.uploadCta}</Link>
            <Link href="/menu" className={buttonClass("ghost")}><ListPlus className="h-4 w-4" aria-hidden />{t.sales.editMenu}</Link>
            <Link href={noMenu ? "/menu" : primary.href} className={buttonClass("primary")}>
              {noMenu ? <ListPlus className="h-4 w-4" aria-hidden /> : <primary.Icon className="h-4 w-4" aria-hidden />}
              {noMenu ? t.sales.addMenu : primary.label}
            </Link>
          </div>
        </div>
      </header>

      {isDay(sp.saved) && <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">{fill(t.sales.entry.saved, { day: dayLabel(t, lang, sp.saved, s.today) })}</p>}
      {sp.deleted !== undefined && /^\d+$/.test(sp.deleted) && (
        <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">
          {fill(t.sales.wipe.done, { rows: sp.deleted })}{sp.taps === "kept" ? ` ${t.sales.wipe.tapsKept}` : ""}
        </p>
      )}
      {sp.sample && <p className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">{ins.sampleNote}</p>}
      {noMenu && <p className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">{t.sales.noMenu}</p>}
      {unpriced.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">
          <AlertTriangle className="h-4 w-4" aria-hidden />
          <span className="min-w-0 flex-1">{fill(b.unpriced, { names: unpriced.map((o) => o.name).join(", ") })}</span>
          <Link href="/menu" className="underline underline-offset-2">{b.unpricedFix}</Link>
        </p>
      )}
      {isDemoMode() && insights.daysRecorded === 0 && (
        <Card className="py-4 sm:py-4">
          <form action={loadSampleAction} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] font-semibold">{ins.emptyDemo}</p>
            <Button type="submit" variant="ghost">{ins.loadSample}</Button>
          </form>
        </Card>
      )}

      {/* ------------------------------------------------ four KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tone="dark" title={b.kSold} value={week.recordedDays ? fmt.num(week.units) : "–"} chip={<Chip diff={rel(week.unitsPerDay, prevWeek.unitsPerDay)} pct={pct} />} sub={prevWeek.unitsPerDay ? b.vsPrev : waitPrev}
          chart={<MiniBars values={last7.map((d) => (d.recorded ? d.units : null))} tone="dark" />}
          link={{ href: noMenu ? "/menu" : primary.href, label: noMenu ? t.sales.addMenu : primary.label }} />
        <Kpi tone="white" title={b.kRevenue} value={week.revenue !== null ? fmt.money(week.revenue) : "–"} chip={<Chip diff={rel(week.revenuePerDay, prevWeek.revenuePerDay)} pct={pct} />} sub={week.revenue === null ? b.noPrices : prevWeek.revenuePerDay ? b.vsPrev : waitPrev}
          chart={<Spark values={last7.map((d) => d.revenue)} />}
          link={{ href: "/menu", label: t.sales.editMenu }} />
        <Kpi tone="grey" title={b.kWaste} value={pct(week.wasteRate)} chip={<Chip diff={week.wasteRate !== null && prevWeek.wasteRate !== null ? week.wasteRate - prevWeek.wasteRate : null} pct={pct} points lowerIsBetter />} sub={week.wasteRate === null ? ins.noMadeAhead : prevWeek.wasteRate !== null ? b.vsPrev : waitPrev}
          chart={week.wasteRate !== null ? <Ring value={1 - week.wasteRate} label={pct(1 - week.wasteRate)} caption={b.soldShare} /> : null}
          link={{ href: "#items", label: b.seeItems }} />
        <Kpi tone="greyDark" title={b.kDays} value={`${board.recordedRecent}/${RECENT_DAYS}`} sub={b.ofSeven}
          chart={<MiniBars values={last7.map((d) => (d.recorded ? 1 : null))} tone="light" presence />}
          link={firstMissing ? { href: `/sales/entry?day=${firstMissing}`, label: b.addMissing } : { href: primary.href, label: primary.label }} />
      </div>

      {/* ------------------------------------------------ performance gauge */}
      <section className="relative overflow-hidden rounded-card bg-[var(--hero-bg)] p-6 text-[var(--hero-ink)] shadow-[inset_0_0_0_1px_var(--hero-rim)] sm:p-8">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold">
          <Gauge className="h-[18px] w-[18px]" aria-hidden /> {b.perfTitle}
        </h2>
        <div className="mt-4 grid items-center gap-6 md:grid-cols-[minmax(0,360px)_1fr] md:gap-10">
          <GaugeArc ratio={performance?.ratio ?? null} label={performance ? fmt.num(performance.ratio * 100) : "–"} caption={b.perfOf} />
          <div className="max-w-xl">
            {performance ? (
              <>
                <p className="text-[20px] font-extrabold">{perfLabel}</p>
                <p className="mt-1 text-[14px] text-[var(--hero-muted)]">{fill(b.perfBasis, { n: performance.days })}</p>
              </>
            ) : (
              <div>
                <p className="text-[20px] font-extrabold">{b.perfWaitTitle}</p>
                <p className="mt-1 text-[14px] text-[var(--hero-muted)]">{b.perfWaitBody}</p>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 w-40 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--hero-ink)_15%,transparent)]" aria-hidden>
                    <div className="h-full rounded-full bg-[var(--hero-ink)]" style={{ width: `${(board.perfReadyDays / MIN_PERF_DAYS) * 100}%` }} />
                  </div>
                  <span className="text-[13px] font-bold tabular-nums">{fill(b.perfProgress, { have: board.perfReadyDays, need: MIN_PERF_DAYS })}</span>
                </div>
              </div>
            )}
            {board.notes.length > 0 && (
              <ul className="mt-4 grid gap-2">
                {board.notes.map((n, i) => (
                  <li key={i} className="flex gap-2.5 text-[14px] leading-snug">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--hero-ink)]" aria-hidden />
                    <span>{noteText(n)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/chronos" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-bold underline-offset-4 hover:underline">
              <Sparkles className="h-4 w-4" aria-hidden /> {b.askChronos} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <p className="mt-2 text-[11.5px] text-[var(--hero-faint)]">{b.notesBuiltin}</p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ bar chart */}
      <section className="relative min-w-0 rounded-card bg-[var(--card-solid)] p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[17px] font-extrabold">
            <CalendarDays className="h-[18px] w-[18px]" aria-hidden /> {b.chartTitle}
            <span className="hidden text-[13px] font-semibold text-muted-foreground sm:inline">· {b.chartTag}</span>
          </h2>
          <SourceBadge source={source} t={t} />
        </div>
        {board.chartAvg === null ? (
          <div className="grid h-60 place-items-center rounded-[18px] border-[1.5px] border-dashed border-border-strong px-6 text-center">
            <div className="grid justify-items-center gap-3">
              <p className="max-w-md text-[15px] font-bold">{b.chartEmpty}</p>
              <Link href={noMenu ? "/menu" : primary.href} className={buttonClass("primary")}>{noMenu ? t.sales.addMenu : primary.label}</Link>
            </div>
          </div>
        ) : (
          <>
          <div className="relative h-60">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <div key={f} className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${f * 100}%` }} aria-hidden>
                <span className="absolute -top-2.5 left-0 bg-[var(--card-solid)] pr-1.5 text-[11px] font-semibold text-muted-foreground tabular-nums">{fmt.num(chartMax * f)}</span>
              </div>
            ))}
            {board.chartAvg !== null && (
              <div className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-[var(--border-strong)]" style={{ bottom: `${(board.chartAvg / chartMax) * 100}%` }} aria-hidden>
                <span className="absolute -top-3 right-0 rounded-full bg-[var(--card-solid)] px-2 py-0.5 text-[11.5px] font-bold shadow-[inset_0_0_0_1px_var(--border-strong)]">{fill(b.avg, { n: fmt.num(board.chartAvg) })}</span>
              </div>
            )}
            <ol className="absolute inset-y-0 left-9 right-0 grid items-end gap-1 sm:gap-2.5" style={cols}>
              {board.chart.map((d) => {
                const tip = d.recorded
                  ? [formatDay(t, lang, d.day), fill(b.tipItems, { n: fmt.num(d.units) }), d.revenue !== null ? fmt.money(d.revenue) : null, d.vsUsual !== null ? `${d.vsUsual >= 0 ? "+" : "−"}${pct(Math.abs(d.vsUsual))} (${wdInline(t, lang, weekdayOf(d.day))})` : null].filter(Boolean).join(" · ")
                  : `${formatDay(t, lang, d.day)} · ${b.notRecorded}`;
                const focus = d.day === lastRecorded;
                return (
                  <li key={d.day} className="group relative flex h-full items-end">
                    {d.recorded ? (
                      <div
                        tabIndex={0}
                        aria-label={tip}
                        className={cn("w-full rounded-t-full rounded-b-[6px] outline-offset-2", focus ? "bg-[var(--primary)]" : "shadow-[inset_0_0_0_1px_var(--border-strong)] group-hover:brightness-90")}
                        style={{
                          height: `${Math.max(3, (d.units / chartMax) * 100)}%`,
                          ...(focus ? {} : { backgroundImage: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--foreground) 18%, transparent) 0 2px, transparent 2px 7px)" }),
                        }}
                      />
                    ) : (
                      <Link href={`/sales/entry?day=${d.day}`} aria-label={`${tip}. ${b.add}`} className="grid h-10 w-full place-items-center rounded-[10px] border-[1.5px] border-dashed border-border-strong text-[14px] font-bold text-muted-foreground hover:text-foreground">
                        <span aria-hidden>+</span>
                      </Link>
                    )}
                    <span role="tooltip" className="pointer-events-none absolute bottom-[calc(100%+6px)] left-1/2 z-20 hidden w-max max-w-[200px] -translate-x-1/2 rounded-[12px] bg-[var(--hero-bg)] px-3 py-2 text-[12px] font-semibold leading-snug text-[var(--hero-ink)] shadow-lg group-focus-within:block group-hover:block">
                      {tip}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
          <ol className="ml-9 mt-2 grid gap-1 sm:gap-2.5" style={cols} aria-hidden>
            {board.chart.map((d) => (
              <li key={d.day} className={cn("truncate text-center text-[10.5px] font-bold sm:text-[11px]", d.day === s.today ? "text-foreground" : "text-muted-foreground")}>
                {t.sales.weekdaysShort[weekdayOf(d.day)]}
              </li>
            ))}
          </ol>
          </>
        )}
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          {fill(ins.daysRecorded, { n: insights.daysRecorded })}
          {insights.bestWeekday !== null && <> · {fill(ins.bestDay, { day: wdInline(t, lang, insights.bestWeekday) })}</>}
        </p>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* ------------------------------------------------ how much to make */}
        <Card>
          <CardHead Icon={ChefHat} title={b.makeTitle} right={<span className="rounded-full bg-[var(--src-default-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--src-default)]">{ins.estimate}</span>} />
          <nav aria-label={ins.suggestFor} className="mb-3 flex flex-wrap gap-1">
            {Array.from({ length: 7 }, (_, i) => addDays(s.today, i + 1)).map((d) => (
              <Link key={d} href={`/sales?for=${d}`} aria-current={d === forDay ? "date" : undefined} className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-bold", d === forDay ? "bg-primary text-primary-ink" : "bg-muted text-muted-foreground hover:text-foreground")}>
                {t.sales.weekdaysShort[weekdayOf(d)]}
              </Link>
            ))}
          </nav>
          {insights.daysUntilSuggestions > 0 ? (
            <div>
              <p className="text-[16px] font-extrabold">{fill(ins.notEnoughTitle, { n: insights.daysUntilSuggestions })}</p>
              <p className="mt-1 text-[13.5px] text-muted-foreground">{ins.notEnoughBody}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border)]" aria-hidden>
                <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${(insights.daysRecorded / (insights.daysRecorded + insights.daysUntilSuggestions)) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-[12.5px] text-muted-foreground">{fill(ins.progress, { have: insights.daysRecorded, need: insights.daysRecorded + insights.daysUntilSuggestions })}</p>
            </div>
          ) : insights.suggestions.length === 0 ? (
            <p className="text-muted-foreground">{ins.noMadeAhead}</p>
          ) : (
            <ul className="grid divide-y divide-border">
              {insights.suggestions.map((sg) => (
                <li key={sg.productId} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-bold leading-snug">{sg.name}</span>
                    {sg.status === "estimate" && sg.usuallyMade !== null && sg.usuallyLeft !== null && <span className="block text-[12px] text-muted-foreground">{fill(ins.usually, { made: sg.usuallyMade, left: sg.usuallyLeft })}</span>}
                  </span>
                  {sg.status === "estimate" ? (
                    <span className="flex items-center gap-1.5 text-right text-[15px] font-extrabold tabular-nums">
                      {sg.oftenSoldOut && <AlertTriangle className="h-4 w-4 text-[var(--src-default)]" aria-label={ins.soldOutWarn} />}
                      {sg.low === sg.high ? fill(ins.makeOne, { n: sg.low }) : fill(ins.make, { low: sg.low, high: sg.high })}
                    </span>
                  ) : (
                    <span className="text-right text-[12.5px] font-semibold text-[var(--src-default)]">{fill(ins.needMore, { n: sg.need - sg.have, day: wdLong })}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12px] text-muted-foreground">{fill(ins.estimateNote, { day: wdLong })}</p>
        </Card>

        {/* ------------------------------------------------ items */}
        <Card id="items" className="scroll-mt-6">
          <CardHead Icon={Package} title={ins.topProducts} tag={b.itemsTag} right={<SourceBadge source={source} t={t} />} />
          {noMenu ? (
            <div className="grid justify-items-start gap-3">
              <p className="text-[14px] font-semibold">{t.sales.noMenu}</p>
              <Link href="/menu" className={buttonClass("primary")}><ListPlus className="h-4 w-4" aria-hidden />{t.sales.addMenu}</Link>
            </div>
          ) : (
            <ul className="grid divide-y divide-border">
              {insights.products.map((p) => {
                const item = s.menu.find((o) => o.id === p.productId);
                const made = item?.madeAhead;
                const m = item ? itemMargin(item, basis) : null;
                return (
                  <li key={p.productId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-bold leading-snug">{p.name}</span>
                      <span className="block text-[12px] text-muted-foreground">
                        {fill(ins.perDay, { n: fmt.num(p.avgSoldPerDay, 1) })}
                        {made && p.sellThrough !== null && <> · {ins.colSoldOut}: {fill(ins.soldOutDays, { n: p.soldOutDays })}</>}
                      </span>
                      <span className="block text-[12px] font-semibold">
                        {m ? (
                          <>{fill(b.profitEach, { n: fmt.money(m.profit) })}{m.costFrom === "estimate" && <span className="font-normal text-muted-foreground"> · {b.costEstimated}</span>}</>
                        ) : (
                          <span className="text-[var(--src-default)]">{b.profitNoPrice}</span>
                        )}
                      </span>
                    </span>
                    {made ? (
                      p.wasteRate === null ? <Pill tone="muted">{ins.notCounted}</Pill> : <Pill tone={p.wasteRate >= 0.2 ? "warn" : "good"}>{ins.colWaste}: {pct(p.wasteRate)}</Pill>
                    ) : (
                      <Pill tone="muted">{ins.madeToOrder}</Pill>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!noMenu && basis && (
            <p className="mt-3 text-[12px] text-muted-foreground">
              {b.profitNote}{" "}
              {estimated && fill(basis.ownShare ? b.estimateOwn : b.estimateTypical, { pct: fmt.num(basis.foodCostShare * 100) })}
            </p>
          )}
          {insights.totals.wasteRate !== null && <p className="mt-3 text-[13.5px] font-semibold">{fill(ins.wasteTotal, { pct: pct(insights.totals.wasteRate), n: fmt.num(insights.totals.unsold ?? 0) })}</p>}
        </Card>
      </div>

      <Card>
        <ModePicker t={t} mode={mode} />
        {allSales.length > 0 && (
          <div className="mt-5 border-t border-border pt-4">
            <DeleteAllSales t={t} rows={allSales.length} first={formatDay(t, lang, allDays[0]!)} last={formatDay(t, lang, allDays.at(-1)!)} />
          </div>
        )}
      </Card>
      <p className="px-1 text-[12.5px] text-muted-foreground">{fromTill ? `${t.sales.sourceNote} ${t.sales.sourceTill}` : t.sales.sourceNote}</p>
    </div>
  );
}

const KPI_TONE = {
  dark: "bg-[var(--hero-bg)] text-[var(--hero-ink)] shadow-[inset_0_0_0_1px_var(--hero-rim)]",
  white: "bg-[var(--card-solid)] shadow-[inset_0_0_0_1px_var(--border)]",
  grey: "glass",
  greyDark: "glass [background:color-mix(in_srgb,var(--foreground)_9%,var(--card))]",
} as const;

function Kpi({ tone, title, value, chip, sub, chart, link }: { tone: keyof typeof KPI_TONE; title: string; value: string; chip?: ReactNode; sub: string; chart?: ReactNode; link: { href: string; label: string } }) {
  const dark = tone === "dark";
  return (
    <section className={cn("relative flex min-w-0 flex-col rounded-card p-5", KPI_TONE[tone])}>
      <h2 className={cn("flex items-center gap-1.5 text-[14px] font-bold", dark ? "text-[var(--hero-muted)]" : "text-muted-foreground")}>
        {title} <Info className="h-3.5 w-3.5 opacity-60" aria-hidden />
      </h2>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">{value}</p>
          {chip && <div className="mt-3">{chip}</div>}
          <p className={cn("mt-1.5 text-[12.5px] leading-snug", dark ? "text-[var(--hero-muted)]" : "text-muted-foreground")}>{sub}</p>
        </div>
        {chart && <div className="shrink-0">{chart}</div>}
      </div>
      <div className={cn("mt-auto border-t border-dashed pt-3", dark ? "border-[var(--hero-rim)]" : "border-border-strong")}>
        <Link href={link.href} className="mt-1 inline-block text-[13px] font-bold underline decoration-1 underline-offset-4 hover:decoration-2">{link.label}</Link>
      </div>
    </section>
  );
}

/** A green chip for better, red for worse. Nothing when there is nothing to compare. */
function Chip({ diff, pct, points, lowerIsBetter }: { diff: number | null; pct: (x: number | null) => string; points?: boolean; lowerIsBetter?: boolean }) {
  if (diff === null) return null;
  const flat = Math.abs(diff) < 0.005;
  const good = flat ? null : diff > 0 !== !!lowerIsBetter;
  const Icon = diff >= 0 ? ArrowUp : ArrowDown;
  const text = points ? `${(Math.abs(diff) * 100).toFixed(1)} pt` : pct(Math.abs(diff));
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12px] font-extrabold tabular-nums",
        good === null ? "bg-[color-mix(in_srgb,currentColor_12%,transparent)]" : good ? "bg-[#d9f2e2] text-[#14532d]" : "bg-[#fbe0de] text-[#8f1d1d]",
      )}
    >
      {!flat && <Icon className="h-3 w-3" aria-hidden />}
      {text}
    </span>
  );
}

/** Seven small bars, oldest first. A null is a day with no record: a short faint stub. */
function MiniBars({ values, tone, presence }: { values: Array<number | null>; tone: "dark" | "light"; presence?: boolean }) {
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <div className="flex h-12 items-end gap-1" aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          className={cn(
            "w-2 rounded-full",
            v === null ? "h-1.5 bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : tone === "dark" ? (i === values.length - 1 ? "bg-[var(--hero-ink)]" : "bg-[color-mix(in_srgb,var(--hero-ink)_55%,transparent)]") : "bg-[var(--primary)]",
          )}
          style={v === null ? undefined : { height: presence ? "100%" : `${Math.max(12, (v / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

/** A small line of the last 7 days; a gap where a day has no number. */
function Spark({ values }: { values: Array<number | null> }) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const max = Math.max(...known);
  const min = Math.min(...known);
  const w = 86;
  const h = 44;
  const x = (i: number) => (i / (values.length - 1)) * (w - 8) + 4;
  const y = (v: number) => h - 5 - ((v - min) / (max - min || 1)) * (h - 12);
  const segs: string[][] = [[]];
  values.forEach((v, i) => (v === null ? segs.push([]) : segs.at(-1)!.push(`${x(i)},${y(v)}`)));
  let lastI = values.length - 1;
  while (values[lastI] === null) lastI--;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {segs.filter((sg) => sg.length > 1).map((sg, i) => (
        <polyline key={i} points={sg.join(" ")} fill="none" stroke="var(--foreground)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      ))}
      <circle cx={x(lastI)} cy={y(values[lastI]!)} r="4" fill="var(--card-solid)" stroke="var(--foreground)" strokeWidth="2" />
    </svg>
  );
}

function Ring({ value, label, caption }: { value: number; label: string; caption: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="grid justify-items-center gap-0.5">
      <div className="relative grid h-14 w-14 place-items-center">
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
          <circle cx="28" cy="28" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="5" />
          <circle cx="28" cy="28" r={r} fill="none" stroke="var(--foreground)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * Math.min(1, Math.max(0, value))} ${c}`} />
        </svg>
        <span className="relative text-[12px] font-extrabold tabular-nums">{label}</span>
      </div>
      <span className="text-[10.5px] font-semibold text-muted-foreground">{caption}</span>
    </div>
  );
}

/** Half-circle gauge from 50% to 150% of a usual week, with tick marks; 100 sits at the top. */
function GaugeArc({ ratio, label, caption }: { ratio: number | null; label: string; caption: string }) {
  const cx = 160;
  const cy = 165;
  const r = 118;
  const f = ratio === null ? 0 : Math.min(1, Math.max(0, ratio - 0.5));
  const at = (tt: number, rad: number) => {
    const a = Math.PI * (1 - tt);
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)] as const;
  };
  const [sx, sy] = at(0, r);
  const [ex, ey] = at(f, r);
  const [tx, ty] = at(1, r);
  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      <svg viewBox="0 0 320 195" className="w-full" aria-hidden>
        <defs>
          <linearGradient id="gauge-fill" x1="0" x2="1">
            <stop offset="0" stopColor="var(--hero-faint)" stopOpacity="0.45" />
            <stop offset="1" stopColor="var(--hero-ink)" />
          </linearGradient>
        </defs>
        {Array.from({ length: 41 }, (_, i) => {
          const tt = i / 40;
          const long = i % 10 === 0;
          const [x1, y1] = at(tt, r + 18);
          const [x2, y2] = at(tt, r + (long ? 32 : 25));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--hero-ink)" strokeOpacity={ratio !== null && tt <= f ? 0.9 : 0.28} strokeWidth={long ? 2.5 : 1.5} strokeLinecap="round" />;
        })}
        <path d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${tx} ${ty}`} fill="none" stroke="var(--hero-ink)" strokeOpacity="0.13" strokeWidth="22" strokeLinecap="round" />
        {ratio !== null && f > 0 && <path d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`} fill="none" stroke="url(#gauge-fill)" strokeWidth="22" strokeLinecap="round" />}
        {ratio !== null && (
          <>
            <circle cx={ex} cy={ey} r="13" fill="var(--hero-bg)" stroke="var(--hero-ink)" strokeWidth="4" />
            <circle cx={ex} cy={ey} r="4" fill="var(--hero-ink)" />
          </>
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-[44px] font-extrabold leading-none tabular-nums">{label}</p>
        <p className="mt-1 text-[13px] text-[var(--hero-muted)]">{caption}</p>
      </div>
    </div>
  );
}

function CardHead({ Icon, title, tag, right }: { Icon: typeof Package; title: string; tag?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-extrabold">
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
        <span>{title}</span>
        {tag && <span className="hidden whitespace-nowrap text-[13px] font-semibold text-muted-foreground sm:inline">· {tag}</span>}
      </h2>
      {right}
    </div>
  );
}

function Pill({ tone, children }: { tone: "good" | "warn" | "muted"; children: ReactNode }) {
  const style = {
    good: "bg-[var(--src-verified-bg)] text-[var(--src-verified)]",
    warn: "bg-[var(--src-default-bg)] text-[var(--src-default)]",
    muted: "bg-transparent text-muted-foreground shadow-[inset_0_0_0_1px_var(--border-strong)]",
  }[tone];
  return <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold tabular-nums", style)}>{children}</span>;
}
