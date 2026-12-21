"use client";
import Link from "next/link";
import { AlertTriangle, Clock, FlaskConical, Info, OctagonAlert } from "lucide-react";
import type { AssumptionRecord, Range, SimulatedRange, Slot, Warning } from "@platform/engines";
import { fill, type Dict, type Lang } from "@/i18n";
import { ASSUMPTION_KIND, makeFmt, type Fmt } from "@/lib/simulate/fmt";
import { daysLabel } from "@/lib/simulate/describe";
import type { RunResult, ExplainedBasis } from "@/lib/simulate/run";
import { isKnownWarning, sortWarnings } from "@/lib/simulate/warnings";
import { Card } from "@/components/ui/card";
import { ResultHero } from "./result-hero";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { ASSUMPTION_FACT } from "@/lib/profile/editable";
import { ExplainBody } from "@/components/explain-figure";
import { Fragment, useState } from "react";

type Ok = Extract<RunResult, { ok: true }>;

/** Rows of the comparison table, in order. `good` says which direction is better for the owner. */
const METRICS: Array<{ key: string; kind: "money" | "count" | "share" | "hours"; good: "up" | "down" | "none" }> = [
  { key: "operatingProfit", kind: "money", good: "up" },
  { key: "revenue", kind: "money", good: "up" },
  { key: "labourCost", kind: "money", good: "down" },
  { key: "foodCost", kind: "money", good: "none" },
  { key: "labourShareOfRevenue", kind: "share", good: "down" },
  { key: "avgSpendPerCover", kind: "money", good: "none" },
  { key: "coversServed", kind: "count", good: "up" },
  { key: "coversLostToCapacity", kind: "count", good: "down" },
  { key: "coversLostToClosedHours", kind: "count", good: "down" },
  { key: "openHours", kind: "hours", good: "none" },
  { key: "staffHours", kind: "hours", good: "none" },
  // Only for changes to the owner's own time.
  { key: "ownerHoursFreed", kind: "hours", good: "up" },
  { key: "ownerTimeValue", kind: "money", good: "up" },
  { key: "profitWithOwnerTime", kind: "money", good: "up" },
];
const OWNER_METRICS = new Set(["ownerHoursFreed", "ownerTimeValue", "profitWithOwnerTime"]);

export function Results({ t, lang, currency, name, res, sample = false }: { t: Dict; lang: Lang; currency: string; name: string; res: Ok; sample?: boolean }) {
  const r = res.result;
  const s = t.simulate.result;
  const f = makeFmt(lang, currency);
  const d = r.delta.operatingProfit!;
  const [explainOpen, setExplainOpen] = useState<string | null>(null);
  const X = t.risks.explain;

  return (
    <div className="grid gap-4 fade-up">
      <ResultHero
        t={t}
        name={name}
        verdict={r.verdict}
        delta={d}
        hourly={r.detail.hourlyAtMostLikely}
        hasSerious={r.warnings.some((w) => w.severity === "serious")}
        money={f.money}
        num={(n) => f.num(n)}
      />
      <p className="flex items-start gap-2 rounded-[12px] bg-muted px-4 py-3 text-[13.5px] font-semibold text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {t.common.disclaimer}
      </p>

      {r.warnings.length > 0 && <WarningsCard t={t} warnings={r.warnings} f={f} />}
      {r.detail.pricing && <PricingCard t={t} res={res} f={f} />}
      {r.detail.owner && <OwnerCard t={t} res={res} f={f} sample={sample} />}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <h3 className="text-[15px] font-extrabold">{s.compareTitle}</h3>
          <p className="mb-3 text-[12.5px] text-muted-foreground">{s.compareHelp} {X.help}</p>
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13.5px]">
              <thead>
                <tr className="text-[12px] font-bold text-muted-foreground">
                  <th className="px-1 py-2 font-bold">{s.colMetric}</th>
                  <th className="px-1 py-2 font-bold">{s.colToday}</th>
                  <th className="px-1 py-2 font-bold">{s.colScenario}</th>
                  <th className="px-1 py-2 font-bold">{s.colDelta}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {METRICS.map((m) => {
                  const b = r.baseline[m.key];
                  const sc = r.scenario[m.key];
                  const dl = r.delta[m.key];
                  if (!b || !sc || !dl) return null;
                  if (OWNER_METRICS.has(m.key) && !r.detail.owner) return null;
                  const tone = toneFor(dl.p50, m.good, m.kind === "money" ? 0.5 : m.kind === "share" ? 0.0005 : 0.5);
                  const today = res.explain?.baseline[m.key as keyof typeof res.explain.baseline];
                  const changed = res.explain?.scenario?.[m.key as keyof typeof res.explain.baseline];
                  const isOpen = explainOpen === m.key;
                  return (
                    <Fragment key={m.key}>
                      <tr className={m.key === "operatingProfit" ? "font-bold" : ""}>
                        <td className="px-1 py-2.5 font-semibold">
                          {today ? (
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setExplainOpen(isOpen ? null : m.key)}
                              title={X.open}
                              className="text-left underline decoration-dotted underline-offset-[3px] hover:text-accent-ink"
                            >
                              {s.metrics[m.key]}
                            </button>
                          ) : (
                            s.metrics[m.key]
                          )}
                        </td>
                        <RangeCell r={b} fmt={(n) => f.byKind(m.kind, n)} />
                        <RangeCell r={sc} fmt={(n) => f.byKind(m.kind, n)} />
                        <RangeCell r={dl} fmt={(n) => f.byKind(m.kind, n, true)} className={tone} />
                      </tr>
                      {isOpen && today && (
                        <tr>
                          <td colSpan={4} className="px-1 pb-3">
                            <div className={cn("grid gap-3 rounded-[14px] bg-muted/70 p-3", changed && "md:grid-cols-2")}>
                              <div>
                                <div className="mb-1 text-[12px] font-extrabold">{s.colToday}</div>
                                <ExplainBody t={t} f={f} figure={today} bases={res.bases} p50={b.p50} />
                              </div>
                              {changed && (
                                <div>
                                  <div className="mb-1 text-[12px] font-extrabold">{s.colScenario}</div>
                                  <ExplainBody t={t} f={f} figure={changed} bases={res.bases} p50={sc.p50} />
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid content-start gap-4">
          <ProfitBars t={t} today={r.baseline.operatingProfit!} withChange={r.scenario.operatingProfit!} f={f} />
          <DriversCard t={t} r={res} f={f} />
        </div>
      </div>

      <HourlyCard t={t} res={res} f={f} />
      <AssumptionsCard t={t} res={res} f={f} sample={sample} />

      <p className="px-1 text-[11.5px] text-muted-foreground">
        {fill(s.technical, { engine: r.engine.id, version: r.engine.version, runs: f.num(r.runs), seed: r.seed, digest: r.inputDigest.slice(0, 12) })}
      </p>
    </div>
  );
}

function toneFor(v: number, good: "up" | "down" | "none", eps: number) {
  if (good === "none" || Math.abs(v) < eps) return "";
  const better = good === "up" ? v > 0 : v < 0;
  return better ? "text-[var(--src-verified)]" : "text-[#b4452f] dark:text-[#f08a72]";
}

function RangeCell({ r, fmt, className }: { r: SimulatedRange; fmt: (n: number) => string; className?: string }) {
  const flat = r.p10 === r.p90;
  return (
    <td className={cn("px-1 py-2.5 align-top tabular-nums", className)}>
      <div className="font-bold">{fmt(r.p50)}</div>
      {!flat && (
        <div className="text-[11.5px] font-medium text-muted-foreground">
          {fmt(r.p10)} … {fmt(r.p90)}
        </div>
      )}
    </td>
  );
}


function ProfitBars({ t, today, withChange, f }: { t: Dict; today: SimulatedRange; withChange: SimulatedRange; f: Fmt }) {
  const s = t.simulate.result;
  const lo = Math.min(0, today.p10, withChange.p10);
  const hi = Math.max(0, today.p90, withChange.p90);
  const pad = (hi - lo) * 0.06 || 1;
  const min = lo - pad;
  const span = hi + pad - min;
  const x = (v: number) => `${((v - min) / span) * 100}%`;
  const bar = (label: string, r: SimulatedRange, accent: boolean) => (
    <div>
      <div className="mb-1 flex justify-between text-[12.5px] font-bold">
        <span>{label}</span>
        <span className="tabular-nums">{f.money(r.p50)}</span>
      </div>
      <div className="relative h-7 rounded-[8px] bg-muted">
        <div
          className={cn("absolute inset-y-1 rounded-[6px]", accent ? "bg-[var(--src-simulated)]/35" : "bg-foreground/15")}
          style={{ left: x(r.p10), width: `calc(${x(r.p90)} - ${x(r.p10)})` }}
        />
        <div className={cn("absolute inset-y-0 w-[3px] rounded-full", accent ? "bg-[var(--src-simulated)]" : "bg-foreground/70")} style={{ left: `calc(${x(r.p50)} - 1.5px)` }} />
      </div>
      <div className="mt-0.5 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{f.money(r.p10)}</span>
        <span>{f.money(r.p90)}</span>
      </div>
    </div>
  );
  return (
    <Card>
      <h3 className="mb-3 text-[15px] font-extrabold">{s.profitBars}</h3>
      <div className="relative grid gap-3">
        {min < 0 && hi + pad > 0 && <div className="pointer-events-none absolute inset-y-0 w-px bg-border-strong" style={{ left: x(0) }} aria-hidden />}
        {bar(s.colToday, today, false)}
        {bar(s.colScenario, withChange, true)}
      </div>
    </Card>
  );
}

function slotsText(t: Dict, slots: Slot[] | undefined) {
  if (!slots?.length) return "";
  const s = t.simulate;
  const shown = slots.slice(0, 5).map((x) => `${s.dayNames[x.day as keyof typeof s.dayNames] ?? x.day} ${String(x.hour).padStart(2, "0")}:00`);
  return shown.join(", ") + (slots.length > 5 ? ` ${fill(s.result.andMore, { n: slots.length - 5 })}` : "");
}

function warningText(t: Dict, w: Warning, f: Fmt): string {
  if (!isKnownWarning(w)) return w.message;
  const p = w.params ?? {};
  const s = t.simulate;
  return fill(s.result.warnings[w.code] ?? w.message, {
    count: p.count !== undefined ? f.num(p.count) : "",
    total: p.total ?? "",
    slots: slotsText(t, p.slots),
    day: p.day ? (s.dayNames[p.day as keyof typeof s.dayNames] ?? p.day) : "",
    hours: (p.hours ?? []).map((h) => `${String(h).padStart(2, "0")}:00`).join(", "),
    value: p.value !== undefined ? f.money(p.value) : "",
  });
}

function WarningsCard({ t, warnings, f }: { t: Dict; warnings: Warning[]; f: Fmt }) {
  const s = t.simulate.result;
  const STYLE = {
    serious: { icon: OctagonAlert, cls: "bg-[#fbe9e5] text-[#9a3420] dark:bg-[rgb(240_138_114/.12)] dark:text-[#f3a28f]" },
    caution: { icon: AlertTriangle, cls: "bg-[var(--src-default-bg)] text-[var(--src-default)]" },
    info: { icon: Info, cls: "bg-muted text-muted-foreground" },
  } as const;
  return (
    <Card>
      <h3 className="mb-3 text-[15px] font-extrabold">{s.warningsTitle}</h3>
      <ul className="grid gap-2">
        {sortWarnings(warnings).map((w, i) => {
          const st = STYLE[w.severity];
          const Icon = st.icon;
          return (
            <li key={`${w.code}-${i}`} className={cn("flex gap-3 rounded-[12px] px-3.5 py-3", st.cls)}>
              <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden />
              <div>
                <div className="text-[11.5px] font-extrabold uppercase tracking-[0.06em]">{s.severity[w.severity]}</div>
                <p className="text-[14px] font-semibold leading-snug text-foreground">{warningText(t, w, f)}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function DriversCard({ t, r, f }: { t: Dict; r: Ok; f: Fmt }) {
  const s = t.simulate.result;
  const drivers = r.result.drivers.slice(0, 4);
  const max = Math.max(...drivers.map((d) => d.swing), 1);
  return (
    <Card>
      <h3 className="text-[15px] font-extrabold">{s.driversTitle}</h3>
      <p className="mb-3 text-[12.5px] text-muted-foreground">{s.driversHelp}</p>
      {drivers.length === 0 ? (
        <p className="text-[13.5px] text-muted-foreground">{s.noDrivers}</p>
      ) : (
        <ol className="grid gap-3">
          {drivers.map((d) => (
            <li key={d.key}>
              <div className="text-[13.5px] font-bold">{s.assumptions[d.key] ?? d.label}</div>
              <div className="my-1 h-1.5 rounded-full bg-muted">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(d.swing / max) * 100}%` }} />
              </div>
              <div className="text-[12px] tabular-nums text-muted-foreground">
                {fill(s.driverLowHigh, { low: f.money(d.atLow, true), high: f.money(d.atHigh, true) })}
                {d.uncertaintyShare !== undefined && d.uncertaintyShare >= 0.005 && (
                  <span className="font-bold text-foreground"> · {fill(t.risks.uncertainty.share, { p: f.pct(d.uncertaintyShare) })}</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {r.result.uncertainty && r.result.uncertainty.otherShare >= 0.005 && (
        <p className="mt-3 text-[12px] text-muted-foreground">{fill(t.risks.uncertainty.other, { p: f.pct(r.result.uncertainty.otherShare) })}</p>
      )}
    </Card>
  );
}

const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function HourlyCard({ t, res, f }: { t: Dict; res: Ok; f: Fmt }) {
  const s = t.simulate.result;
  type Row = (typeof res.result.detail.hourlyAtMostLikely.baseline)[number];
  const { baseline, scenario } = res.result.detail.hourlyAtMostLikely;
  const key = (r: { day: string; hour: number }) => `${r.day}:${r.hour}`;
  const before = new Map(baseline.map((r) => [key(r), r]));
  const after = new Map(scenario.map((r) => [key(r), r]));

  const arrow = (a: string, b: string) => (a === b ? a : `${a} → ${b}`);
  const cell = (r: Row | undefined, pick: (r: Row) => string) => (r && r.open ? pick(r) : s.hourlyClosed);
  const line = (a: Row | undefined, b: Row | undefined) => [
    arrow(String(a?.staff ?? 0), String(b?.staff ?? 0)),
    arrow(cell(a, (r) => f.num(r.demand, 1)), cell(b, (r) => f.num(r.demand, 1))),
    arrow(cell(a, (r) => f.num(r.lostToCapacity, 1)), cell(b, (r) => f.num(r.lostToCapacity, 1))),
    arrow(f.money(a?.contribution ?? 0), f.money(b?.contribution ?? 0)),
  ];

  // Changed hours, with identical days merged ("Mon–Fri 14–15") so the table stays short.
  const groups = new Map<string, { hour: number; days: string[]; cells: string[] }>();
  for (const k of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(k);
    const b = after.get(k);
    if (a && b && a.open === b.open && a.staff === b.staff && a.labourCost === b.labourCost) continue;
    const [day, hour] = k.split(":") as [string, string];
    const cells = line(a, b);
    const sig = `${hour}|${cells.join("|")}`;
    const g = groups.get(sig) ?? { hour: Number(hour), days: [], cells };
    g.days.push(day);
    groups.set(sig, g);
  }
  const rows = [...groups.values()].sort(
    (a, b) => Math.min(...a.days.map((d) => DAY_ORDER.indexOf(d))) - Math.min(...b.days.map((d) => DAY_ORDER.indexOf(d))) || a.hour - b.hour,
  );
  const hh = (h: number) => String(h).padStart(2, "0");

  // A price change alters no hour's staffing or opening: the table would only say "no hour changes".
  if (rows.length === 0 && res.result.detail.pricing) return null;
  return (
    <Card>
      <h3 className="text-[15px] font-extrabold">{s.hourlyTitle}</h3>
      <p className="mb-3 text-[12.5px] text-muted-foreground">{s.hourlyHelp}</p>
      {rows.length === 0 ? (
        <p className="text-[13.5px] text-muted-foreground">{s.noHourly}</p>
      ) : (
        <div className="-mx-1 max-h-[440px] overflow-auto">
          <table className="w-full min-w-[560px] text-left text-[13px] tabular-nums">
            <thead className="sticky top-0 bg-card-solid">
              <tr className="text-[12px] text-muted-foreground">
                {(["hour", "staff", "customers", "notServed", "profit"] as const).map((c) => (
                  <th key={c} className="px-1 py-2 font-bold">
                    {s.hourlyCols[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((g) => (
                <tr key={`${g.days.join()}-${g.hour}`}>
                  <td className="px-1 py-2 font-bold">
                    {daysLabel(t, g.days)} {hh(g.hour)}–{hh(g.hour + 1)}
                  </td>
                  {g.cells.map((c, i) => (
                    <td key={i} className="px-1 py-2">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function PricingCard({ t, res, f }: { t: Dict; res: Ok; f: Fmt }) {
  const p = t.simulate.price;
  const pr = res.result.detail.pricing!;
  const rise = pr.priceChange > 0;
  const share = res.result.assumptionsUsed.find((a) => a.key === "priceSalesShare");
  const signed = (n: number) => f.pct(n, true);
  const scope = share ? fill(p.scopePartText, { share: f.pct(share.value as number) }) : p.scopeAllText;
  const be = pr.breakEvenItemsSoldChange;
  const own = pr.elasticitySource !== "default";
  return (
    <Card>
      <h3 className="text-[15px] font-extrabold">{p.cardTitle}</h3>
      <p className="mt-1 text-[14px] leading-relaxed">
        {fill(p.reaction, { p: signed(pr.priceChange), scope, likely: signed(pr.itemsSoldChange.atMostLikely), low: signed(pr.itemsSoldChange.atLow), high: signed(pr.itemsSoldChange.atHigh) })}
      </p>
      <p className="mt-1 text-[12.5px] text-muted-foreground">{own ? p.reactionOwn : p.reactionGuess}</p>
      <div className="mt-4 rounded-[14px] bg-accent-soft px-4 py-3">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.06em] text-accent-ink">{p.breakEvenTitle}</p>
        <p className="mt-1 text-[15px] font-bold leading-snug">
          {be === null
            ? pr.priceOnly ? p.breakEvenNone : p.breakEvenMixed
            : fill(rise ? p.breakEvenRise : p.breakEvenCut, { q: f.pct(Math.abs(be)) })}
        </p>
      </div>
      <div className="mt-4 flex gap-3 rounded-[14px] p-4 shadow-[inset_0_0_0_1px_var(--border-strong)]">
        <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" aria-hidden />
        <div>
          <p className="text-[14.5px] font-extrabold">{p.testTitle}</p>
          <ol className="mt-1.5 grid list-decimal gap-1 pl-5 text-[13.5px] leading-relaxed">
            <li>{fill(rise ? p.testStep1Rise : p.testStep1Cut, { p: f.pct(Math.abs(pr.priceChange)) })}</li>
            <li>{p.testStep2}</li>
            <li>{be === null ? p.testStep3NoBreakEven : fill(rise ? p.testStep3Rise : p.testStep3Cut, { q: f.pct(Math.abs(be)) })}</li>
          </ol>
          <Link href="/profile/edit/price_test?from=simulate" className="mt-2 inline-block text-[13.5px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
            {own ? p.testUpdate : p.testEnter}
          </Link>
        </div>
      </div>
    </Card>
  );
}

function OwnerCard({ t, res, f, sample }: { t: Dict; res: Ok; f: Fmt; sample: boolean }) {
  const o = t.simulate.owner;
  const r = res.result;
  const ow = r.detail.owner!;
  const cash = r.delta.operatingProfit!;
  const both = r.delta.profitWithOwnerTime!;
  const own = ow.hourValueSource !== "default";
  const range = (x: { p10: number; p50: number; p90: number }) => fill(o.range, { likely: f.money(Math.round(x.p50), true), low: f.money(Math.round(x.p10), true), high: f.money(Math.round(x.p90), true) });
  return (
    <Card>
      <h3 className="flex items-center gap-2 text-[15px] font-extrabold">
        <Clock className="h-4 w-4 text-accent-ink" aria-hidden /> {o.cardTitle}
      </h3>
      <p className="mt-1 text-[14px] leading-relaxed">{fill(o.hoursBack, { n: f.num(ow.hoursFreed) })}</p>
      <p className="mt-1 text-[14px] leading-relaxed">{fill(o.cash, { range: range(cash) })}</p>
      <div className="mt-4 rounded-[14px] bg-accent-soft px-4 py-3">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.06em] text-accent-ink">{o.breakEvenTitle}</p>
        <p className="mt-1 text-[15px] font-bold leading-snug">
          {ow.breakEvenHourValue === null ? o.breakEvenNone : ow.breakEvenHourValue > 0 ? fill(o.breakEven, { v: f.money(ow.breakEvenHourValue) }) : o.breakEvenFree}
        </p>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed">
        {fill(own ? o.valueOwn : o.valueGuess, { low: f.money(ow.hourValue.low), likely: f.money(ow.hourValue.mode), high: f.money(ow.hourValue.high) })}{" "}
        {fill(o.together, { range: range(both) })}
      </p>
      {!sample && (
        <Link href="/profile/edit/owner_hour_value?from=simulate" className="mt-2 inline-block text-[13.5px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
          {own ? o.valueUpdate : o.valueEnter}
        </Link>
      )}
    </Card>
  );
}

function basisText(t: Dict, basis: string | undefined, bases: Record<string, ExplainedBasis>): string | null {
  if (!basis) return null;
  const e = bases[basis];
  if (!e) return basis;
  return fill(t.simulate.bases[e.code], e.values);
}

function AssumptionsCard({ t, res, f, sample = false }: { t: Dict; res: Ok; f: Fmt; sample?: boolean }) {
  const s = t.simulate.result;
  const value = (a: AssumptionRecord) => {
    const kind = ASSUMPTION_KIND[a.key] ?? "count";
    const one = (n: number) => f.byKind(kind, n);
    const v = a.value as number | Range;
    return typeof v === "number" || v.low === v.high
      ? one(typeof v === "number" ? v : v.mode)
      : `${one(v.low)} – ${one(v.high)} (${fill(t.profile.format.likely, { v: one(v.mode) })})`;
  };
  const rows: Array<{ key: string; label: string; value: string | null; source: AssumptionRecord["source"]; basis: string | null }> = [
    ...res.inputs.map((i) => ({ key: i.key, label: s.assumptions[i.key] ?? i.key, value: null, source: i.source, basis: basisText(t, i.basis, res.bases) })),
    ...res.result.assumptionsUsed.map((a) => ({ key: a.key, label: s.assumptions[a.key] ?? a.label, value: value(a), source: a.source, basis: basisText(t, a.basis, res.bases) })),
  ];
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-extrabold">{s.assumptionsTitle}</h3>
          <p className="text-[12.5px] text-muted-foreground">{s.assumptionsHelp}</p>
        </div>
        {!sample && (
          <Link href="/profile" className="text-[13.5px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
            {s.seeProfile}
          </Link>
        )}
      </div>
      <ul className="grid gap-x-8 divide-y divide-border md:grid-cols-2 md:divide-y-0">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[1fr_auto] items-start gap-2 py-2.5 md:border-b md:border-border">
            <div>
              <div className="text-[13px] font-bold text-muted-foreground">{r.label}</div>
              {r.value && <div className="text-[14.5px] font-semibold tabular-nums">{r.value}</div>}
              {r.basis && <div className="mt-0.5 text-[12px] text-muted-foreground">{t.sources.basis}: {r.basis}</div>}
            </div>
            <div className="flex flex-col items-end gap-1">
              <SourceBadge source={r.source} t={t} />
              {!sample && ASSUMPTION_FACT[r.key] && (
                <Link href={`/profile/edit/${ASSUMPTION_FACT[r.key]}?from=simulate`} className="text-[12.5px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
                  {r.source === "default" ? t.edit.replace : t.edit.change}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
