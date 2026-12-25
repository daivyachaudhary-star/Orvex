import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n";
import { getStore } from "@/lib/store";
import { addDays, todayIn } from "@/lib/sales/day";
import { BACKTEST_DAYS, backtestOn, backtestRows, loadRiskSetup } from "@/lib/risks/load";
import { makeFmt } from "@/lib/simulate/fmt";
import { Card, HeroCard } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { DayForm, RemoveDay } from "./day-form";

export default async function BacktestPage() {
  const store = getStore();
  const r = await loadRiskSetup(store);
  if (!r.ok && r.error === "signed_out") redirect("/login");
  const { lang, t } = await getI18n();
  const R = t.risks;
  const B = R.backtest;
  if (!r.ok) {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{R.errors[r.error] ?? R.errors.failed}</p>
        <Link href={r.error === "no_business" ? "/onboarding" : "/profile"} className={buttonClass("primary")}>
          {r.error === "no_business" ? t.landing.cta : t.landing.ctaContinue}
        </Link>
      </Card>
    );
  }
  const { setup } = r;
  const today = todayIn(setup.business.timezone);
  const rows = await backtestRows(store, r.businessId, today);
  const result = backtestOn(setup, rows);
  const profileStats = result.profileOnly.revenue ?? result.profileOnly.customers;
  const f = makeFmt(lang, setup.business.currency);
  const gross = (net: number) => net * (1 + setup.vatRate);
  const byDay = new Map(rows.map((x) => [x.day, x]));
  const err = (e: number | null) => (e === null ? "–" : f.pct(e, true));
  const days = [...result.days].reverse();
  const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : lang === "et" ? "et-EE" : "ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{R.eyebrow}</p>
        <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em]">{B.title}</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-[var(--hero-muted)]">{B.help}</p>
      </HeroCard>

      <Card>
        <h2 className="mb-3 text-[16px] font-extrabold">{B.formTitle}</h2>
        <DayForm t={t} currency={setup.business.currency} maxDay={addDays(today, -1)} minDay={addDays(today, -BACKTEST_DAYS)} />
      </Card>

      {(result.revenue || result.customers) && (
        <Card>
          <h2 className="text-[16px] font-extrabold">{B.statsTitle}</h2>
          <ul className="mt-2 grid gap-1.5 text-[14px]">
            {result.revenue && (
              <li>
                {fill(B.statsRevenue, { mape: f.pct(result.revenue.meanAbsPctError), n: result.revenue.days, mae: f.money(gross(result.revenue.meanAbsError)), inside: f.pct(result.revenue.insideRange) })}{" "}
                {Math.abs(result.revenue.bias) >= 0.02 && fill(B.bias, { dir: result.revenue.bias < 0 ? B.biasHigh : B.biasLow, p: f.pct(Math.abs(result.revenue.bias)) })}
              </li>
            )}
            {result.customers && (
              <li>{fill(B.statsCustomers, { mape: f.pct(result.customers.meanAbsPctError), n: result.customers.days, inside: f.pct(result.customers.insideRange) })}</li>
            )}
            {profileStats && (
              <li className="text-muted-foreground">{fill(B.statsProfile, { mape: f.pct(profileStats.meanAbsPctError), inside: f.pct(profileStats.insideRange) })}</li>
            )}
          </ul>
          <ul className="mt-3 grid gap-1 text-[13.5px] font-semibold">
            {result.readout.map((k) => (
              <li key={k} className="rounded-[12px] bg-muted px-3 py-2">{B.readout[k]}</li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted-foreground">{B.ignores}</p>
        </Card>
      )}

      <Card>
        {days.length === 0 ? (
          <p className="text-[14px] text-muted-foreground">{B.none}</p>
        ) : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13.5px]">
              <thead>
                <tr className="text-[12px] font-bold text-muted-foreground">
                  <th className="px-1 py-2">{B.colDay}</th>
                  <th className="px-1 py-2">{B.revenue}</th>
                  <th className="px-1 py-2">{B.customers}</th>
                  <th className="px-1 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {days.map((d) => {
                  const row = byDay.get(d.day);
                  const fromTracker = row?.revenueGross == null && row?.trackerRevenueGross != null;
                  return (
                    <tr key={d.day} className="align-top">
                      <td className="px-1 py-2.5">
                        <div className="font-bold">{dayName(d.day)}</div>
                        <div className="text-[11.5px] text-muted-foreground">{d.staffingFrom === "actual" && row?.staff != null ? fill(B.staffActual, { n: row.staff }) : B.staffProfile}</div>
                      </td>
                      {!d.predicted ? (
                        <td colSpan={2} className="px-1 py-2.5 text-muted-foreground">{B.closedInProfile}</td>
                      ) : (
                        <>
                          <td className="px-1 py-2.5 tabular-nums">
                            {d.actual.revenueNet === null ? (
                              "–"
                            ) : (
                              <>
                                <div><span className="text-muted-foreground">{B.colActual}:</span> <span className="font-bold">{f.money(gross(d.actual.revenueNet))}</span> {fromTracker && <span className="text-[11px] text-muted-foreground">({B.fromTracker})</span>}</div>
                                <div><span className="text-muted-foreground">{B.colPredicted}:</span> {f.money(gross(d.predicted.revenue.p50))} <span className="text-[11.5px] text-muted-foreground">({f.money(gross(d.predicted.revenue.p10))}…{f.money(gross(d.predicted.revenue.p90))})</span></div>
                                <div className="text-[12px]">{B.colError}: <span className="font-bold">{err(d.revenueError)}</span> · {d.revenueInsideRange ? B.inside : B.outside}</div>
                              </>
                            )}
                          </td>
                          <td className="px-1 py-2.5 tabular-nums">
                            {d.actual.customers === null ? (
                              "–"
                            ) : (
                              <>
                                <div><span className="text-muted-foreground">{B.colActual}:</span> <span className="font-bold">{f.num(d.actual.customers)}</span></div>
                                <div><span className="text-muted-foreground">{B.colPredicted}:</span> {f.num(d.predicted.customers.p50)} <span className="text-[11.5px] text-muted-foreground">({f.num(d.predicted.customers.p10)}…{f.num(d.predicted.customers.p90)})</span></div>
                                <div className="text-[12px]">{B.colError}: <span className="font-bold">{err(d.customersError)}</span> · {d.customersInsideRange ? B.inside : B.outside}</div>
                              </>
                            )}
                          </td>
                        </>
                      )}
                      <td className="px-1 py-2.5 text-right">
                        <div className="flex flex-col items-end gap-1">
                          <SourceBadge source={row?.source ?? "user_provided"} t={t} />
                          {row && (row.revenueGross !== null || row.customers !== null || row.staff !== null) && <RemoveDay label={B.remove} day={d.day} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Link href="/risks" className={buttonClass("ghost", "justify-self-start")}>{t.common.back}</Link>
    </div>
  );
}
