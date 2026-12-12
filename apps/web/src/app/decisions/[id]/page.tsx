import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import type { AssumptionRecord, Range } from "@platform/engines";
import { getI18n } from "@/i18n/server";
import { fill, type Dict } from "@/i18n";
import { getStore } from "@/lib/store";
import { compareOutcome, type Comparison, type Explanation, type MetricCheck } from "@/lib/decisions/compare";
import { todayIn } from "@/lib/decisions/record";
import { PINNED_METRICS, type Band, type Decision, type PinnedMetric } from "@/lib/decisions/types";
import { explainBasis } from "@/lib/simulate/explain";
import { describeChange } from "@/lib/simulate/describe";
import { ASSUMPTION_KIND, makeFmt, type Fmt, type MetricKind } from "@/lib/simulate/fmt";
import { ASSUMPTION_FACT } from "@/lib/profile/editable";
import { longDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { Card, HeroCard } from "@/components/ui/card";
import { SourceBadge } from "@/components/ui/source-badge";
import { CheckIn } from "./check-in";

const KIND: Record<PinnedMetric, MetricKind> = {
  operatingProfit: "money",
  revenue: "money",
  labourCost: "money",
  coversServed: "count",
  coversLostToCapacity: "count",
  staffHours: "hours",
};
const GOOD: Record<PinnedMetric, "up" | "down" | "none"> = {
  operatingProfit: "up",
  revenue: "up",
  labourCost: "down",
  coversServed: "up",
  coversLostToCapacity: "down",
  staffHours: "none",
};
/** Engine assumption → profile number that sets it, for the "replace it" link. */
const FIX_FACT: Record<string, string> = { ...ASSUMPTION_FACT, demandLevel: ASSUMPTION_FACT.demand! };

export default async function DecisionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const [{ id }, { new: isNew }] = await Promise.all([params, searchParams]);
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  if (!biz) redirect("/onboarding");
  const d = await store.getDecision(biz.id, id);
  if (!d) notFound();
  const { lang, t } = await getI18n();
  const s = t.decisions.detail;
  const f = makeFmt(lang, biz.currency);
  const today = todayIn(biz.timezone);
  const vat = (await store.currentFacts(biz.id)).find((x) => x.key === "vat_rate")?.value;
  const profit = d.prediction.metrics.operatingProfit?.delta;
  const cmp = d.outcome ? compareOutcome(d, d.outcome) : null;

  return (
    <div className="grid gap-4">
      <Link href="/decisions" className="flex w-fit items-center gap-1.5 text-[13.5px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {s.back}
      </Link>
      {isNew && (
        <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">
          {fill(s.newBanner, { date: longDate(lang, d.checkInOn) })}
        </p>
      )}

      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.eyebrow}</p>
        <h1 className="mt-2 text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[34px]">{d.title}</h1>
        <p className="mt-2 text-[13.5px] font-semibold text-[var(--hero-muted)]">
          {[fill(d.startsOn <= today ? s.started : s.starts, { date: longDate(lang, d.startsOn) }), fill(s.checkInOn, { date: longDate(lang, d.checkInOn) }), fill(s.recorded, { date: longDate(lang, d.decidedOn) })].join(" · ")}
        </p>
        <div className="mt-5 grid gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-[13px] font-bold text-[var(--hero-muted)]">{s.changesTitle}</p>
            <ul className="mt-1 grid gap-0.5 text-[15px] font-semibold">
              {d.scenario.draft.changes.map((c, i) => (
                <li key={i}>{describeChange(t, c)}</li>
              ))}
            </ul>
            {d.description && (
              <p className="mt-3 max-w-xl text-[14px] text-[var(--hero-muted)]">
                <span className="font-bold">{s.note}:</span> {d.description}
              </p>
            )}
          </div>
          {profit && (
            <div className="sm:text-right">
              <div className="flex items-center gap-2 sm:justify-end">
                <p className="text-[13px] font-bold text-[var(--hero-muted)]">{s.headline}</p>
                <SourceBadge source="simulated" t={t} />
              </div>
              <p className="text-[40px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">{f.money(profit.p50, true)}</p>
              {profit.p10 !== profit.p90 && (
                <p className="mt-1.5 text-[13.5px] font-semibold tabular-nums text-[var(--hero-ink)]">{fill(s.range, { low: f.money(profit.p10, true), high: f.money(profit.p90, true) })}</p>
              )}
            </div>
          )}
        </div>
      </HeroCard>

      {cmp && d.outcome && <ComparisonCard t={t} f={f} d={d} cmp={cmp} lang={lang} />}
      {cmp && <ExplanationsCard t={t} f={f} cmp={cmp} />}

      <CheckIn
        t={t}
        lang={lang}
        decisionId={d.id}
        startsOn={d.startsOn}
        checkInOn={d.checkInOn}
        todayDate={today}
        vatLabel={f.pct(typeof vat === "number" ? vat : 0)}
        currency={biz.currency}
        previous={d.outcome}
      />

      <PredictionCard t={t} f={f} d={d} />
      <AssumptionsCard t={t} f={f} assumptions={d.assumptions} />

      <p className="flex items-center gap-1.5 px-1 text-[11.5px] text-muted-foreground">
        <Lock className="h-3 w-3" aria-hidden />
        {fill(s.technical, {
          engine: d.engine.id,
          version: d.engine.version,
          runs: f.num(d.engine.runs),
          seed: d.engine.seed,
          digest: d.engine.inputDigest.slice(0, 12),
          facts: d.factsUsed.length,
        })}
      </p>
    </div>
  );
}

function PredictionCard({ t, f, d }: { t: Dict; f: Fmt; d: Decision }) {
  const s = t.decisions.detail;
  const cell = (b: Band, kind: MetricKind, signed = false, cls = "") => (
    <td className={cn("px-1 py-2.5 align-top tabular-nums", cls)}>
      <div className="font-bold">{f.byKind(kind, b.p50, signed)}</div>
      {b.p10 !== b.p90 && (
        <div className="text-[11.5px] font-medium text-muted-foreground">
          {f.byKind(kind, b.p10, signed)} … {f.byKind(kind, b.p90, signed)}
        </div>
      )}
    </td>
  );
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-extrabold">{s.predictedTitle}</h2>
          <p className="text-[12.5px] text-muted-foreground">{s.predictedHelp}</p>
        </div>
        <SourceBadge source="simulated" t={t} />
      </div>
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[13.5px]">
          <thead>
            <tr className="text-[12px] text-muted-foreground">
              <th className="px-1 py-2 font-bold">{s.colMetric}</th>
              <th className="px-1 py-2 font-bold">{s.colToday}</th>
              <th className="px-1 py-2 font-bold">{s.colWith}</th>
              <th className="px-1 py-2 font-bold">{s.colDelta}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {PINNED_METRICS.map((k) => {
              const m = d.prediction.metrics[k];
              if (!m) return null;
              const eps = KIND[k] === "money" ? 0.5 : 0.5;
              const v = m.delta.p50;
              const tone =
                GOOD[k] === "none" || Math.abs(v) < eps ? "" : (GOOD[k] === "up" ? v > 0 : v < 0) ? "text-[var(--src-verified)]" : "text-[#b4452f] dark:text-[#f08a72]";
              return (
                <tr key={k} className={k === "operatingProfit" ? "font-bold" : ""}>
                  <td className="px-1 py-2.5 font-semibold">{t.simulate.result.metrics[k]}</td>
                  {cell(m.baseline, KIND[k])}
                  {cell(m.scenario, KIND[k])}
                  {cell(m.delta, KIND[k], true, tone)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const METRIC_KIND: Record<MetricCheck["metric"], MetricKind> = { revenue: "money", labourCost: "money", coversServed: "count", staffHours: "hours" };

function ComparisonCard({ t, f, d, cmp, lang }: { t: Dict; f: Fmt; d: Decision; cmp: Comparison; lang: Parameters<typeof longDate>[0] }) {
  const s = t.decisions.compare;
  const o = d.outcome!;
  const POS = {
    inside: "bg-[var(--src-verified-bg)] text-[var(--src-verified)]",
    below: "bg-[var(--src-default-bg)] text-[var(--src-default)]",
    above: "bg-[var(--src-default-bg)] text-[var(--src-default)]",
  } as const;
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-extrabold">{s.title}</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {fill(s.help, { start: longDate(lang, o.periodStart), end: longDate(lang, o.periodEnd), weeks: f.num(o.weeks, 1) })}
          </p>
        </div>
        <span className="rounded-full bg-muted px-3 py-1 text-[13px] font-extrabold">{fill(s.summary, { inside: cmp.inside, total: cmp.checks.length })}</span>
      </div>
      <ul className="grid gap-5">
        {cmp.checks.map((c) => {
          const kind = METRIC_KIND[c.metric];
          const v = (n: number, signed = false) => f.byKind(kind, n, signed);
          return (
            <li key={c.metric} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[14.5px] font-extrabold">{s.metrics[c.metric]}</h3>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-bold", POS[c.position])}>{s.positions[c.position]}</span>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-3 text-[13px]">
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-muted-foreground">
                      {s.actual}
                    </div>
                    <div className="text-[18px] font-extrabold tabular-nums">{v(c.actual)}</div>
                    <SourceBadge source="user_provided" t={t} className="mt-0.5" />
                  </div>
                  <div>
                    <div className="font-bold text-muted-foreground">{s.predicted}</div>
                    <div className="text-[15px] font-bold tabular-nums">
                      {c.exact ? fill(s.exact, { v: v(c.predicted.p50) }) : `${v(c.predicted.p10)} – ${v(c.predicted.p90)}`}
                    </div>
                    <div className="text-[12px] tabular-nums text-muted-foreground">{fill(s.mostLikely, { v: v(c.predicted.p50) })}</div>
                    <SourceBadge source="simulated" t={t} className="mt-0.5" />
                  </div>
                </div>
              </div>
              <div className="self-center">
                <RangeBar c={c} />
                <p className="mt-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                  {fill(s.gap, { gap: v(c.gap, true), pct: f.pct(c.gapShare, true) })}
                </p>
                {c.closerToToday && c.position !== "inside" && (
                  <p className="mt-1 text-[12.5px] font-semibold text-[var(--src-default)]">{fill(s.closerToToday, { today: v(c.today.p50) })}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 border-t border-border pt-3 text-[12.5px] text-muted-foreground">{s.eighty}</p>
    </Card>
  );
}

/** p10–p90 band, a tick at the most likely value, a faint tick for "no change", and a dot for the actual. */
function RangeBar({ c }: { c: MetricCheck }) {
  const b = c.band;
  const lo = Math.min(b.p10, c.actual, c.today.p50);
  const hi = Math.max(b.p90, c.actual, c.today.p50);
  const pad = (hi - lo) * 0.08 || Math.max(Math.abs(hi) * 0.1, 1);
  const min = lo - pad;
  const span = hi + pad - min;
  const x = (n: number) => `${((n - min) / span) * 100}%`;
  const inside = c.position === "inside";
  return (
    <div className="relative h-9" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" />
      <div className="absolute top-1/2 h-4 -translate-y-1/2 rounded-[6px] bg-[var(--src-simulated)]/30" style={{ left: x(b.p10), width: `calc(${x(b.p90)} - ${x(b.p10)})` }} />
      <div className="absolute top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[var(--src-simulated)]" style={{ left: `calc(${x(c.predicted.p50)} - 1.5px)` }} />
      <div className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-foreground/40" style={{ left: x(c.today.p50) }} />
      <div
        className={cn(
          "absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card shadow-[0_0_0_1px_var(--border-strong)]",
          inside ? "bg-[var(--src-verified)]" : "bg-[var(--src-default)]",
        )}
        style={{ left: x(c.actual) }}
      />
    </div>
  );
}

function explanationText(t: Dict, f: Fmt, e: Explanation): string {
  const s = t.decisions.compare;
  const base = s.explain[e.code]?.[e.direction] ?? e.code;
  const m = s.measured[e.code];
  if (!m || Object.keys(e.values).length === 0) return base;
  const money = e.code === "ticket" || e.code === "wage";
  const vals = Object.fromEntries(Object.entries(e.values).map(([k, n]) => [k, money ? f.money(n) : f.num(n)]));
  return `${base} ${fill(m, vals)}`;
}

function ExplanationsCard({ t, f, cmp }: { t: Dict; f: Fmt; cmp: Comparison }) {
  const s = t.decisions.compare;
  return (
    <Card>
      <h2 className="text-[15px] font-extrabold">{s.explainTitle}</h2>
      {cmp.explanations.length === 0 ? (
        <p className="mt-2 text-[14px] text-muted-foreground">{s.allInside}</p>
      ) : (
        <>
          <p className="mb-3 text-[12.5px] text-muted-foreground">{s.explainHelp}</p>
          <ol className="grid gap-2">
            {cmp.explanations.map((e, i) => {
              const fact = e.assumption ? FIX_FACT[e.assumption] : undefined;
              const hint = e.code === "needCustomers" || e.code === "needStaffHours";
              return (
                <li key={e.code} className={cn("flex gap-3 rounded-[12px] px-3.5 py-3", hint ? "bg-muted" : "bg-[var(--src-default-bg)]/60")}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-card text-[12px] font-extrabold shadow-[inset_0_0_0_1px_var(--border-strong)]">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold leading-snug">{explanationText(t, f, e)}</p>
                    {(e.assumption || fact) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px]">
                        {e.assumption && <span className="font-bold text-muted-foreground">{t.simulate.result.assumptions[e.assumption] ?? e.assumption}</span>}
                        {e.source && <SourceBadge source={e.source} t={t} />}
                        {fact && (
                          <Link href={`/profile/edit/${fact}`} className="font-bold text-accent-ink hover:underline underline-offset-[3px]">
                            {e.source === "default" ? s.fix : s.fixChange}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </Card>
  );
}

function AssumptionsCard({ t, f, assumptions }: { t: Dict; f: Fmt; assumptions: AssumptionRecord[] }) {
  const s = t.decisions.detail;
  const value = (a: AssumptionRecord) => {
    const kind = ASSUMPTION_KIND[a.key] ?? "count";
    const one = (n: number) => f.byKind(kind, n);
    const v = a.value as number | Range;
    return typeof v === "number" || v.low === v.high
      ? one(typeof v === "number" ? v : v.mode)
      : `${one(v.low)} – ${one(v.high)} (${fill(t.profile.format.likely, { v: one(v.mode) })})`;
  };
  const basis = (b: string | undefined) => {
    if (!b) return null;
    const e = explainBasis(b);
    return e ? fill(t.simulate.bases[e.code], e.values) : b;
  };
  return (
    <Card>
      <h2 className="text-[15px] font-extrabold">{s.assumptionsTitle}</h2>
      <p className="mb-3 text-[12.5px] text-muted-foreground">{s.assumptionsHelp}</p>
      <ul className="grid gap-x-8 divide-y divide-border md:grid-cols-2 md:divide-y-0">
        {assumptions.map((a) => (
          <li key={a.key} className="grid grid-cols-[1fr_auto] items-start gap-2 py-2.5 md:border-b md:border-border">
            <div>
              <div className="text-[13px] font-bold text-muted-foreground">{t.simulate.result.assumptions[a.key] ?? a.label}</div>
              <div className="text-[14.5px] font-semibold tabular-nums">{value(a)}</div>
              {basis(a.basis) && (
                <div className="mt-0.5 text-[12px] text-muted-foreground">
                  {t.sources.basis}: {basis(a.basis)}
                </div>
              )}
            </div>
            <SourceBadge source={a.source} t={t} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
