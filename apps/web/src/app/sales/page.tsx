import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AlertTriangle, BarChart3, CheckCircle2, CalendarDays, ChefHat, ClipboardList, FileUp, ListPlus, MousePointerClick, Package, Plus, Sparkles, Target } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { fill, type Dict, type Lang } from "@/i18n";
import { getStore } from "@/lib/store";
import { isDemoMode } from "@/lib/supabase/config";
import { makeFormatter } from "@/lib/format";
import { computeInsights, loadSalesSetup } from "@/lib/sales/insights";
import { buildBoard, partOfDay, RECENT_DAYS, type NoteKind } from "@/lib/sales/board";
import { addDays, isDay, weekdayOf } from "@/lib/sales/day";
import { dayLabel, formatDay } from "@/lib/sales/labels";
import { getEntryMode } from "@/lib/sales/mode";
import { Card } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { ModePicker } from "./mode-picker";
import { loadSampleAction } from "./actions";

/** Weekday names start with a capital in English only. */
const wdInline = (t: Dict, lang: Lang, wd: number) => {
  const w = t.sales.weekdaysLong[wd]!;
  return lang === "en" ? w : w.toLowerCase();
};

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ for?: string; saved?: string; sample?: string }> }) {
  const store = getStore();
  const s = await loadSalesSetup(store);
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { lang, t } = await getI18n();
  const sp = await searchParams;
  const tomorrow = addDays(s.today, 1);
  const forDay = isDay(sp.for) && sp.for > s.today && sp.for <= addDays(s.today, 7) ? sp.for : tomorrow;
  const [mode, { insights, fromTill, rows }] = await Promise.all([getEntryMode(store, s.business.id), computeInsights(store, s.business, s.menu, s.today, forDay)]);
  const ins = t.sales.insights;
  const b = t.sales.board;
  const fmt = makeFormatter(t, lang, s.business.currency);
  const board = buildBoard(s.menu, rows, s.today, insights);
  const wdLong = t.sales.weekdaysLong[insights.forWeekday]!;
  const pct = (x: number | null) => (x === null ? "–" : `${fmt.num(x * 100)}%`);
  const maxUnits = Math.max(1, ...insights.weekdays.map((w) => w.avgUnits));
  const maxRecent = Math.max(1, ...board.recent.map((d) => d.units));
  const source = fromTill ? "verified" : "user_provided";

  const primary = mode === "per_sale" ? { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick } : { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList };
  const secondary = mode === "per_sale" ? { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList } : { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick };
  const todayRow = board.recent[0]!;
  const noMenu = s.menu.length === 0;

  const vsText = (diff: number, wd: number) => {
    const day = wdInline(t, lang, wd);
    return Math.abs(diff) < 0.03 ? fill(b.vsSame, { day }) : fill(diff > 0 ? b.vsUp : b.vsDown, { pct: pct(Math.abs(diff)), day });
  };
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

  return (
    <div className="grid gap-4">
      {/* ------------------------------------------------ greeting */}
      <header className="relative flex flex-wrap items-end justify-between gap-4 overflow-hidden px-1 pt-2">
        <div className="max-w-xl">
          <h1 className="flex items-center gap-2 text-[30px] font-extrabold tracking-[-0.03em] sm:text-[36px]">
            {b.greeting[partOfDay(s.business.timezone)]}
            <Sparkles className="h-6 w-6 text-accent" aria-hidden />
          </h1>
          <p className="mt-1 text-muted-foreground">{b.subtitle}</p>
        </div>
        <span className="pointer-events-none absolute right-6 top-0 hidden h-20 w-20 rounded-full bg-[image:var(--orb)] opacity-90 shadow-[0_0_60px_10px_color-mix(in_srgb,var(--accent)_35%,transparent)] lg:block" aria-hidden />
        <div className="flex flex-wrap gap-2 lg:mr-32">
          <Link href={primary.href} className={buttonClass("primary")}><primary.Icon className="h-4 w-4" aria-hidden />{primary.label}</Link>
          <Link href={secondary.href} className={buttonClass("ghost")}><secondary.Icon className="h-4 w-4" aria-hidden />{secondary.label}</Link>
          <Link href="/sales/import" className={buttonClass("ghost")}><FileUp className="h-4 w-4" aria-hidden />{t.sales.uploadCta}</Link>
          <Link href="/menu" className={buttonClass("ghost")}><ListPlus className="h-4 w-4" aria-hidden />{t.sales.editMenu}</Link>
        </div>
      </header>

      {isDay(sp.saved) && <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">{fill(t.sales.entry.saved, { day: dayLabel(t, lang, sp.saved, s.today) })}</p>}
      {sp.sample && <p className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">{ins.sampleNote}</p>}

      {isDemoMode() && insights.daysRecorded === 0 && (
        <Card className="py-4 sm:py-4">
          <form action={loadSampleAction} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] font-semibold">{ins.emptyDemo}</p>
            <Button type="submit" variant="ghost">{ins.loadSample}</Button>
          </form>
        </Card>
      )}
      {(
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {/* ------------------------------------------------ today */}
            <Card className="flex flex-col">
              <CardHead Icon={ClipboardList} title={b.todayTitle} tag={b.todayTag} right={todayRow.recorded ? <SourceBadge source={source} t={t} /> : undefined} />
              {todayRow.recorded ? (
                <>
                  <p className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] tabular-nums">{fill(b.todayUnits, { n: fmt.num(todayRow.units) })}</p>
                  <p className="mb-3 text-[13.5px] font-semibold text-muted-foreground">
                    {todayRow.revenue !== null && <>{fill(ins.revenue, { v: fmt.money(todayRow.revenue) })} · </>}
                    {todayRow.vsUsual !== null ? vsText(todayRow.vsUsual, weekdayOf(s.today)) : ins.noDayYet}
                  </p>
                  <ul className="grid gap-2">
                    {board.todayItems.slice(0, 4).map((it) => (
                      <li key={it.name} className="flex items-center gap-3 rounded-[14px] bg-muted px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-hidden />
                        <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{it.name}</span>
                        <span className="text-[14px] font-extrabold tabular-nums">{fmt.num(it.sold)}</span>
                        {it.unsold !== null && it.unsold > 0 && <span className="text-[12px] font-semibold text-muted-foreground">{fill(b.leftShort, { n: it.unsold })}</span>}
                      </li>
                    ))}
                  </ul>
                  {board.todayItems.length > 4 && <p className="mt-2 text-[12.5px] font-semibold text-muted-foreground">{fill(b.more, { n: board.todayItems.length - 4 })}</p>}
                </>
              ) : (
                <>
                  <p className="mb-3 text-[15px] font-semibold text-muted-foreground">{noMenu ? t.sales.noMenu : b.todayEmpty}</p>
                  <ul className="grid gap-2" aria-hidden>
                    {[0.7, 0.55, 0.62].map((w, i) => (
                      <li key={i} className="flex items-center gap-3 rounded-[14px] bg-muted px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--border)]">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[color-mix(in_srgb,var(--accent)_45%,transparent)]" />
                        <span className="grid flex-1 gap-1.5">
                          <span className="block h-2 rounded-full bg-[color-mix(in_srgb,var(--foreground)_14%,transparent)]" style={{ width: `${w * 100}%` }} />
                          <span className="block h-2 rounded-full bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]" style={{ width: `${w * 70}%` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <a href="#chronos-notes" className="mt-4 flex items-center gap-2.5 rounded-[14px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-3.5 py-2.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_35%,transparent)]">
                <span className="h-5 w-5 shrink-0 rounded-full bg-[image:var(--orb)]" aria-hidden />
                <span className="min-w-0">{board.notes.length ? fill(b.chip, { n: board.notes.length }) : b.chipEmpty}</span>
              </a>
              <div className="mt-auto pt-4">
                <Link href={noMenu ? "/menu" : primary.href} className="flex items-center gap-2.5 rounded-[14px] bg-accent-soft px-4 py-3 text-[14px] font-bold text-accent-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_30%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]">
                  <primary.Icon className="h-4 w-4 shrink-0" aria-hidden />
                  {noMenu ? t.sales.addMenu : todayRow.recorded ? b.editToday : primary.label}
                </Link>
              </div>
            </Card>

            {/* ------------------------------------------------ recent days */}
            <Card>
              <CardHead Icon={CalendarDays} title={b.recentTitle} tag={b.recentTag} />
              <ol className="grid gap-1.5">
                {board.recent.map((d) => (
                  <li key={d.day} className="grid grid-cols-[4.6rem_1fr] items-center gap-2.5">
                    <span className="text-[12.5px] font-bold capitalize text-muted-foreground">{dayLabel(t, lang, d.day, s.today)}</span>
                    {d.recorded ? (
                      <Link href={`/sales/entry?day=${d.day}`} className="relative flex h-10 items-center justify-between gap-2 overflow-hidden rounded-[10px] bg-accent-soft px-3 hover:shadow-[inset_0_0_0_1.5px_var(--accent)]">
                        <span className="absolute inset-y-0 left-0 rounded-[10px] bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]" style={{ width: `${(d.units / maxRecent) * 100}%` }} aria-hidden />
                        <span className="relative text-[13px] font-extrabold tabular-nums">
                          {fill(ins.units, { n: fmt.num(d.units) })}
                          {d.revenue !== null && <span className="ml-1.5 font-semibold text-muted-foreground">{fmt.money(d.revenue)}</span>}
                        </span>
                        {d.vsUsual !== null && Math.abs(d.vsUsual) >= 0.03 && (
                          <span className={cn("relative rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums", d.vsUsual > 0 ? "bg-[var(--src-verified-bg)] text-[var(--src-verified)]" : "bg-[var(--src-default-bg)] text-[var(--src-default)]")}>
                            {d.vsUsual > 0 ? "+" : "−"}{pct(Math.abs(d.vsUsual))}
                          </span>
                        )}
                      </Link>
                    ) : (
                      <Link href={`/sales/entry?day=${d.day}`} className="flex h-10 items-center justify-between rounded-[10px] border-[1.5px] border-dashed border-border-strong px-3 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground">
                        {b.notRecorded}
                        <span className="inline-flex items-center gap-1 font-bold text-accent-ink"><Plus className="h-3.5 w-3.5" aria-hidden />{b.add}</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[12px] text-muted-foreground">{fill(ins.daysRecorded, { n: insights.daysRecorded })}{insights.firstDay && insights.lastDay && <> · {fill(ins.period, { first: formatDay(t, lang, insights.firstDay), last: formatDay(t, lang, insights.lastDay) })}</>}</p>
            </Card>

            {/* ------------------------------------------------ how much to make */}
            <Card className="flex flex-col">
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
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(insights.daysRecorded / (insights.daysRecorded + insights.daysUntilSuggestions)) * 100}%` }} />
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-muted-foreground">{fill(ins.progress, { have: insights.daysRecorded, need: insights.daysRecorded + insights.daysUntilSuggestions })}</p>
                </div>
              ) : insights.suggestions.length === 0 ? (
                <p className="text-muted-foreground">{ins.noMadeAhead}</p>
              ) : (
                <ul className="grid gap-1.5">
                  {insights.suggestions.map((sg) => (
                    <li key={sg.productId} className="flex items-center gap-2.5 rounded-[12px] px-1 py-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-bold leading-snug">{sg.name}</span>
                        {sg.status === "estimate" && sg.usuallyMade !== null && sg.usuallyLeft !== null && <span className="block text-[12px] text-muted-foreground">{fill(ins.usually, { made: sg.usuallyMade, left: sg.usuallyLeft })}</span>}
                      </span>
                      {sg.status === "estimate" ? (
                        <span className="flex items-center gap-1.5 text-right text-[14.5px] font-extrabold tabular-nums">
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
              <p className="mt-auto pt-3 text-[12px] text-muted-foreground">{fill(ins.estimateNote, { day: wdLong })}</p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            {/* ------------------------------------------------ products */}
            <Card>
              <CardHead Icon={Package} title={ins.topProducts} tag={b.itemsTag} right={<SourceBadge source={source} t={t} />} />
              {noMenu && (
                <div className="grid justify-items-start gap-3 rounded-[14px] bg-muted p-4 shadow-[inset_0_0_0_1px_var(--border)]">
                  <p className="text-[14px] font-semibold">{t.sales.noMenu}</p>
                  <Link href="/menu" className={buttonClass("primary")}><ListPlus className="h-4 w-4" aria-hidden />{t.sales.addMenu}</Link>
                </div>
              )}
              <ul className="grid gap-2">
                {insights.products.map((p, i) => {
                  const made = s.menu.find((o) => o.id === p.productId)?.madeAhead;
                  const high = (p.wasteRate ?? 0) >= 0.2;
                  return (
                    <li key={p.productId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-muted px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-[13px] font-extrabold text-accent-ink">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-bold leading-snug">{p.name}</span>
                        <span className="block text-[12px] text-muted-foreground">
                          {fill(ins.perDay, { n: fmt.num(p.avgSoldPerDay, 1) })}
                          {made && p.sellThrough !== null && <> · {ins.colSoldOut}: {fill(ins.soldOutDays, { n: p.soldOutDays })}</>}
                        </span>
                      </span>
                      {made ? (
                        p.wasteRate === null ? (
                          <Pill tone="muted">{ins.notCounted}</Pill>
                        ) : (
                          <Pill tone={high ? "warn" : "good"}>{ins.colWaste}: {pct(p.wasteRate)}</Pill>
                        )
                      ) : (
                        <Pill tone="muted">{ins.madeToOrder}</Pill>
                      )}
                    </li>
                  );
                })}
              </ul>
              {insights.totals.wasteRate !== null && <p className="mt-3 text-[13.5px] font-semibold">{fill(ins.wasteTotal, { pct: pct(insights.totals.wasteRate), n: fmt.num(insights.totals.unsold ?? 0) })}</p>}
            </Card>

            {/* ------------------------------------------------ CHRONOS notes (built in, no AI) + recording ring */}
            <Card id="chronos-notes" className="flex scroll-mt-6 flex-col">
              <CardHead Icon={Target} title={b.notesTitle} />
              {board.notes.length ? (
                <ul className="grid gap-3">
                  {board.notes.map((n, i) => (
                    <li key={i} className="flex gap-2.5 text-[14px] leading-snug">
                      <CheckCircle2 className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
                      <span>{noteText(n)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-muted-foreground">{b.notesEmpty}</p>
              )}
              <Link href="/chronos" className="mt-3 inline-flex items-center gap-1.5 self-start text-[13px] font-bold text-accent-ink hover:underline">
                <Sparkles className="h-4 w-4" aria-hidden /> {b.askChronos}
              </Link>
              <div className="mt-auto pt-4">
                <div className="flex items-center gap-4 rounded-[18px] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] p-4 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_28%,transparent)]">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15px] font-extrabold">{b.ringTitle}</h3>
                    <p className="mt-1 text-[12.5px] text-muted-foreground">{b.ringBody}</p>
                  </div>
                  <Ring value={board.recordedRecent / RECENT_DAYS} label={fill(b.ringValue, { n: board.recordedRecent })} />
                </div>
                <p className="mt-2 text-[11.5px] text-muted-foreground">{b.notesBuiltin}</p>
              </div>
            </Card>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
            {/* ------------------------------------------------ weekdays */}
            <Card>
              <CardHead Icon={BarChart3} title={ins.byWeekday} right={<SourceBadge source={source} t={t} />} />
              <p className="-mt-1 mb-4 text-[13.5px] text-muted-foreground">{insights.bestWeekday !== null ? fill(ins.bestDay, { day: t.sales.weekdaysLong[insights.bestWeekday]! }) : ins.noDayYet}</p>
              <div className="grid h-44 grid-cols-7 items-end gap-2 sm:gap-3">
                {insights.weekdays.map((w) => (
                  <div key={w.weekday} className="grid h-full grid-rows-[auto_1fr_auto] justify-items-center gap-1">
                    <span className="text-[11.5px] font-bold tabular-nums">{w.daysRecorded ? fmt.num(w.avgUnits) : "–"}</span>
                    <div className="flex w-full items-end">
                      <div className={cn("w-full rounded-t-[8px]", w.weekday === insights.bestWeekday ? "bg-accent" : "bg-[color-mix(in_srgb,var(--accent)_40%,transparent)]")} style={{ height: `${Math.max(4, (w.avgUnits / maxUnits) * 100)}%` }} title={w.avgRevenue !== null ? fill(ins.revenue, { v: fmt.money(w.avgRevenue) }) : undefined} />
                    </div>
                    <span className="text-[12px] font-bold text-muted-foreground">{t.sales.weekdaysShort[w.weekday]}</span>
                  </div>
                ))}
              </div>
              {!insights.totals.revenueComplete && insights.weekdays.some((w) => w.avgRevenue !== null) && <p className="mt-3 text-[12px] text-muted-foreground">{ins.revenuePartial}</p>}
            </Card>
            <Card>
              <ModePicker t={t} mode={mode} />
            </Card>
          </div>
          <p className="px-1 text-[12.5px] text-muted-foreground">{fromTill ? `${t.sales.sourceNote} ${t.sales.sourceTill}` : t.sales.sourceNote}</p>
        </>
      )}
    </div>
  );
}

function CardHead({ Icon, title, tag, right }: { Icon: typeof Plus; title: string; tag?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-extrabold">
        <Icon className="h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
        <span>{title}</span>
        {tag && <span className="hidden whitespace-nowrap text-[13px] sm:inline font-semibold text-muted-foreground">· {tag}</span>}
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

/** A ring that fills to `value` (0–1). The number inside is the label, so screen readers read it. */
function Ring({ value, label }: { value: number; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-[88px] w-[88px] shrink-0 place-items-center">
      <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="7" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * Math.min(1, Math.max(0, value))} ${c}`} />
      </svg>
      <span className="relative text-[18px] font-extrabold tabular-nums">{label}</span>
    </div>
  );
}
