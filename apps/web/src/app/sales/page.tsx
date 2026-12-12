import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardList, FileUp, ListPlus, MousePointerClick } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n";
import { getStore } from "@/lib/store";
import { isDemoMode } from "@/lib/supabase/config";
import { makeFormatter } from "@/lib/format";
import { computeInsights, loadSalesSetup } from "@/lib/sales/insights";
import { addDays, isDay, weekdayOf } from "@/lib/sales/day";
import { dayLabel, formatDay } from "@/lib/sales/labels";
import { getEntryMode } from "@/lib/sales/mode";
import { Card, HeroCard } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { ModePicker } from "./mode-picker";
import { loadSampleAction } from "./actions";

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ for?: string; saved?: string; sample?: string }> }) {
  const store = getStore();
  const s = await loadSalesSetup(store);
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { lang, t } = await getI18n();
  const sp = await searchParams;
  const tomorrow = addDays(s.today, 1);
  const forDay = isDay(sp.for) && sp.for > s.today && sp.for <= addDays(s.today, 7) ? sp.for : tomorrow;
  const [mode, { insights, fromTill }] = await Promise.all([getEntryMode(store, s.business.id), computeInsights(store, s.business, s.menu, s.today, forDay)]);
  const ins = t.sales.insights;
  const fmt = makeFormatter(t, lang, s.business.currency);
  const longDay = (d: string) => (d === tomorrow ? `${t.sales.weekdaysLong[weekdayOf(d)]} (${formatDay(t, lang, d)})` : formatDay(t, lang, d));
  const wdLong = t.sales.weekdaysLong[insights.forWeekday]!;
  const pct = (x: number | null) => (x === null ? "–" : `${fmt.num(x * 100)}%`);
  const maxUnits = Math.max(1, ...insights.weekdays.map((w) => w.avgUnits));

  const primary = mode === "per_sale" ? { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick } : { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList };
  const secondary = mode === "per_sale" ? { href: "/sales/entry", label: t.sales.enterToday, Icon: ClipboardList } : { href: "/sales/live", label: t.sales.sellNow, Icon: MousePointerClick };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-xl">
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em]">{t.sales.title}</h1>
          <p className="text-muted-foreground">{t.sales.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={primary.href} className={buttonClass("primary")}><primary.Icon className="h-4 w-4" aria-hidden />{primary.label}</Link>
          <Link href={secondary.href} className={buttonClass("ghost")}><secondary.Icon className="h-4 w-4" aria-hidden />{secondary.label}</Link>
          <Link href="/sales/import" className={buttonClass("ghost")}><FileUp className="h-4 w-4" aria-hidden />{t.sales.uploadCta}</Link>
          <Link href="/menu" className={buttonClass("ghost")}><ListPlus className="h-4 w-4" aria-hidden />{t.sales.editMenu}</Link>
        </div>
      </div>

      {isDay(sp.saved) && <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">{fill(t.sales.entry.saved, { day: dayLabel(t, lang, sp.saved, s.today) })}</p>}
      {sp.sample && <p className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">{ins.sampleNote}</p>}

      {s.menu.length === 0 ? (
        <Card className="text-center">
          <p className="mb-4">{t.sales.noMenu}</p>
          <Link href="/menu" className={buttonClass("primary")}>{t.sales.addMenu}</Link>
          {isDemoMode() && <SampleOffer label={ins.emptyDemo} cta={ins.loadSample} />}
        </Card>
      ) : insights.daysRecorded === 0 ? (
        <Card className="text-center">
          <p className="mb-4">{ins.empty}</p>
          <Link href={primary.href} className={buttonClass("primary")}>{primary.label}</Link>
          {isDemoMode() && <SampleOffer label={ins.emptyDemo} cta={ins.loadSample} />}
        </Card>
      ) : (
        <>
          {/* ------------------------------------------------ how much to make */}
          <HeroCard>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{fill(ins.daysRecorded, { n: insights.daysRecorded })} · {fill(ins.period, { first: formatDay(t, lang, insights.firstDay!), last: formatDay(t, lang, insights.lastDay!) })}</p>
              <span className="rounded-full bg-[#fdf2e0] px-2.5 py-0.5 text-[12px] font-bold text-[#a5620a]">{ins.estimate}</span>
            </div>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-[-0.03em] sm:text-[30px]">{fill(ins.suggestTitle, { day: longDay(forDay) })}</h2>
            <nav aria-label={ins.suggestFor} className="mt-3 flex flex-wrap gap-1.5">
              {Array.from({ length: 7 }, (_, i) => addDays(s.today, i + 1)).map((d) => (
                <Link key={d} href={`/sales?for=${d}`} aria-current={d === forDay ? "date" : undefined} className={cn("rounded-full px-3 py-1 text-[12.5px] font-bold", d === forDay ? "bg-[var(--hero-ink)] text-accent-deep" : "bg-white/10 text-[var(--hero-muted)] hover:bg-white/20")}>
                  {t.sales.weekdaysShort[weekdayOf(d)]}
                </Link>
              ))}
            </nav>
            {insights.daysUntilSuggestions > 0 ? (
              <div className="mt-5 max-w-xl">
                <p className="text-[18px] font-extrabold">{fill(ins.notEnoughTitle, { n: insights.daysUntilSuggestions })}</p>
                <p className="mt-1 text-[14px] text-[var(--hero-muted)]">{ins.notEnoughBody}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden>
                  <div className="h-full rounded-full bg-[var(--hero-good)]" style={{ width: `${(insights.daysRecorded / (insights.daysRecorded + insights.daysUntilSuggestions)) * 100}%` }} />
                </div>
                <p className="mt-1.5 text-[12.5px] text-[var(--hero-muted)]">{fill(ins.progress, { have: insights.daysRecorded, need: insights.daysRecorded + insights.daysUntilSuggestions })}</p>
              </div>
            ) : insights.suggestions.length === 0 ? (
              <p className="mt-4 text-[var(--hero-muted)]">{ins.noMadeAhead}</p>
            ) : (
              <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
                {insights.suggestions.map((sg) => (
                  <li key={sg.productId} className="rounded-[14px] bg-white/[0.07] p-3.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08)]">
                    <div className="text-[14px] font-bold text-[var(--hero-muted)]">{sg.name}</div>
                    {sg.status === "estimate" ? (
                      <>
                        <div className="mt-0.5 text-[24px] font-extrabold tabular-nums">{sg.low === sg.high ? fill(ins.makeOne, { n: sg.low }) : fill(ins.make, { low: sg.low, high: sg.high })}</div>
                        {sg.usuallyMade !== null && sg.usuallyLeft !== null && <div className="text-[13px] text-[var(--hero-muted)]">{fill(ins.usually, { made: sg.usuallyMade, left: sg.usuallyLeft })}</div>}
                        {sg.oftenSoldOut && <div className="mt-1 text-[12.5px] font-semibold text-[#ffd59a]">{ins.soldOutWarn}</div>}
                        <div className="mt-1 text-[11.5px] text-[var(--hero-faint)]">{fill(ins.basedOn, { n: sg.basedOnDays, day: wdLong })}</div>
                      </>
                    ) : (
                      <div className="mt-0.5 text-[14px] font-semibold text-[#ffd59a]">{fill(ins.needMore, { n: sg.need - sg.have, day: wdLong })}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 max-w-2xl text-[12.5px] text-[var(--hero-faint)]">{fill(ins.estimateNote, { day: wdLong })}</p>
          </HeroCard>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            {/* ------------------------------------------------ weekdays */}
            <Card>
              <h2 className="text-[16px] font-extrabold">{ins.byWeekday}</h2>
              <p className="mb-4 text-[13.5px] text-muted-foreground">
                {insights.bestWeekday !== null ? fill(ins.bestDay, { day: t.sales.weekdaysLong[insights.bestWeekday]! }) : ins.noDayYet}
              </p>
              <ul className="grid gap-2">
                {insights.weekdays.map((w) => (
                  <li key={w.weekday} className="grid grid-cols-[2.2rem_1fr_auto] items-center gap-2.5">
                    <span className="text-[13px] font-bold text-muted-foreground">{t.sales.weekdaysShort[w.weekday]}</span>
                    <div className="h-6 overflow-hidden rounded-md bg-muted">
                      <div className={cn("h-full rounded-md", w.weekday === insights.bestWeekday ? "bg-accent" : "bg-accent/45")} style={{ width: `${(w.avgUnits / maxUnits) * 100}%` }} />
                    </div>
                    <span className="min-w-[4.5rem] text-right text-[13px] font-bold tabular-nums">
                      {w.daysRecorded ? fill(ins.units, { n: fmt.num(w.avgUnits) }) : "–"}
                      {w.avgRevenue !== null && w.daysRecorded > 0 && <span className="block text-[11.5px] font-semibold text-muted-foreground">{fill(ins.revenue, { v: fmt.money(w.avgRevenue) })}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {!insights.totals.revenueComplete && insights.weekdays.some((w) => w.avgRevenue !== null) && <p className="mt-3 text-[12px] text-muted-foreground">{ins.revenuePartial}</p>}
            </Card>

            {/* ------------------------------------------------ products */}
            <Card>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold">{ins.topProducts}</h2>
                <SourceBadge source={fromTill ? "verified" : "user_provided"} t={t} />
              </div>
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[440px] text-[13.5px]">
                  <thead>
                    <tr className="text-left text-[12px] font-bold text-muted-foreground">
                      <th className="px-1 pb-2">{ins.colItem}</th>
                      <th className="px-1 pb-2 text-right">{ins.colAvg}</th>
                      <th className="px-1 pb-2 text-right">{ins.colSellThrough}</th>
                      <th className="px-1 pb-2 text-right">{ins.colWaste}</th>
                      <th className="px-1 pb-2 text-right">{ins.colSoldOut}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {insights.products.map((p, i) => {
                      const made = s.menu.find((o) => o.id === p.productId)?.madeAhead;
                      return (
                        <tr key={p.productId}>
                          <td className="px-1 py-2 font-bold">{i < 3 && p.totalSold > 0 ? <span className="mr-1.5 text-accent-ink">{i + 1}.</span> : null}{p.name}</td>
                          <td className="px-1 py-2 text-right font-bold tabular-nums">{fmt.num(p.avgSoldPerDay, 1)}</td>
                          {made ? (
                            <>
                              <td className="px-1 py-2 text-right tabular-nums">{p.sellThrough === null ? <span className="text-muted-foreground">{ins.notCounted}</span> : pct(p.sellThrough)}</td>
                              <td className={cn("px-1 py-2 text-right tabular-nums", (p.wasteRate ?? 0) >= 0.2 && "font-bold text-[var(--src-default)]")}>{p.wasteRate === null ? "–" : pct(p.wasteRate)}</td>
                              <td className="px-1 py-2 text-right tabular-nums">{p.sellThrough === null ? "–" : fill(ins.soldOutDays, { n: p.soldOutDays })}</td>
                            </>
                          ) : (
                            <td colSpan={3} className="px-1 py-2 text-right text-muted-foreground">{ins.madeToOrder}</td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {insights.totals.wasteRate !== null && (
                <p className="mt-3 text-[13.5px] font-semibold">{fill(ins.wasteTotal, { pct: pct(insights.totals.wasteRate), n: fmt.num(insights.totals.unsold ?? 0) })}</p>
              )}
            </Card>
          </div>
          <p className="px-1 text-[12.5px] text-muted-foreground">{fromTill ? `${t.sales.sourceNote} ${t.sales.sourceTill}` : t.sales.sourceNote}</p>
        </>
      )}
      <Card>
        <ModePicker t={t} mode={mode} />
      </Card>
    </div>
  );
}

function SampleOffer({ label, cta }: { label: string; cta: string }) {
  return (
    <form action={loadSampleAction} className="mt-5 grid justify-items-center gap-2 border-t border-border pt-4">
      <p className="text-[13.5px] text-muted-foreground">{label}</p>
      <Button type="submit" variant="ghost">{cta}</Button>
    </form>
  );
}
