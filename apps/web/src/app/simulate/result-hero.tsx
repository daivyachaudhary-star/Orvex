"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, OctagonAlert } from "lucide-react";
import type { SimulatedDelta, Verdict, cafeHourly } from "@platform/engines";
type HourRow = cafeHourly.HourRow;
import { fill, type Dict } from "@/i18n";
import { SourceBadge } from "@/components/ui/source-badge";

/** Counts from 0 to `to` once, easing out. Shows the final value at once when motion is reduced. */
function useCountUp(to: number, ms = 1700, delay = 700) {
  const [v, setV] = useState(to);
  const first = useRef(true);
  useEffect(() => {
    const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setV(to);
    const from = first.current ? 0 : v;
    first.current = false;
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      setV(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);
  return v;
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/**
 * Running total of the hour-by-hour profit difference through the week, at most-likely values.
 * Real engine output (detail.hourlyAtMostLikely), not a decoration.
 */
export function cumulativeDifference(baseline: HourRow[], scenario: HourRow[]) {
  const key = (r: HourRow) => DAYS.indexOf(r.day) * 24 + r.hour;
  const b = new Map(baseline.map((r) => [key(r), r.contribution]));
  const s = new Map(scenario.map((r) => [key(r), r.contribution]));
  const slots = [...new Set([...b.keys(), ...s.keys()])].sort((x, y) => x - y);
  let run = 0;
  return slots.map((k) => {
    run += (s.get(k) ?? 0) - (b.get(k) ?? 0);
    return { slot: k, day: DAYS[Math.floor(k / 24)]!, total: run };
  });
}

const W = 600;
const H = 150;

function LineChart({ points, t }: { points: Array<{ slot: number; day: string; total: number }>; t: Dict }) {
  const id = useId().replace(/:/g, "");
  if (points.length < 2) return null;
  const ys = points.map((p) => p.total);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(0, ...ys);
  const span = hi - lo || 1;
  const x = (i: number) => 8 + (i / (points.length - 1)) * (W - 16);
  const y = (v: number) => 12 + (1 - (v - lo) / span) * (H - 24);
  // Smooth path through the points (Catmull-Rom → cubic Bézier).
  let d = `M${x(0)},${y(ys[0]!)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i > 0 ? i - 1 : i;
    const p3 = i + 2 < points.length ? i + 2 : i + 1;
    const c1x = x(i) + (x(i + 1) - x(p0)) / 6;
    const c1y = y(ys[i]!) + (y(ys[i + 1]!) - y(ys[p0]!)) / 6;
    const c2x = x(i + 1) - (x(p3) - x(i)) / 6;
    const c2y = y(ys[i + 1]!) - (y(ys[p3]!) - y(ys[i]!)) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${x(i + 1)},${y(ys[i + 1]!)}`;
  }
  const area = `${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const last = points.length - 1;
  const dayStarts = points.map((p, i) => ({ ...p, i })).filter((p, i) => i === 0 || points[i - 1]!.day !== p.day);
  const names = t.simulate.dayNames as Record<string, string>;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[150px] w-full overflow-visible" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--glow)" stopOpacity=".35" />
            <stop offset="100%" stopColor="var(--glow)" stopOpacity="0" />
          </linearGradient>
          <filter id={`b${id}`} x="-10%" y="-50%" width="120%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="rgb(255 255 255 / .22)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        {dayStarts.slice(1).map((p) => (
          <line key={p.slot} x1={x(p.i)} x2={x(p.i)} y1="0" y2={H} stroke="rgb(255 255 255 / .07)" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={area} fill={`url(#f${id})`} className="glow-fill" />
        <path d={d} pathLength={1} fill="none" stroke="var(--glow)" strokeWidth="10" opacity=".45" filter={`url(#b${id})`} className="glow-line" />
        <path d={d} pathLength={1} fill="none" stroke="color-mix(in srgb, var(--glow) 55%, #fff)" strokeWidth="2.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="glow-line" />
      </svg>
      {/* Dot drawn outside the stretched SVG so it stays round. */}
      <div className="relative -mt-[150px] h-[150px]" aria-hidden>
        <span className="glow-pulse absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--glow)]" style={{ left: `${(x(last) / W) * 100}%`, top: y(ys[last]!) }} />
        <span
          className="glow-dot absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--glow)] shadow-[0_0_14px_var(--glow)]"
          style={{ left: `${(x(last) / W) * 100}%`, top: y(ys[last]!) }}
        />
      </div>
      <div className="relative mt-1 h-4 text-[11px] font-bold text-[var(--hero-muted)]/70">
        {dayStarts.map((p) => (
          <span key={p.slot} className="absolute" style={{ left: `${(x(p.i) / W) * 100}%` }}>
            {names[p.day] ?? p.day}
          </span>
        ))}
      </div>
    </div>
  );
}

/** p10–p90 band on a scale that always includes zero, with the likely value marked. */
function RangeBand({ d, money, t }: { d: SimulatedDelta; money: (n: number, signed?: boolean) => string; t: Dict }) {
  const lo = Math.min(0, d.p10);
  const hi = Math.max(0, d.p90);
  const pad = (hi - lo) * 0.08 || 1;
  const pos = (v: number) => `${((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100}%`;
  return (
    <div>
      <div className="relative h-9">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/15" />
        <div className="absolute top-1/2 h-6 w-px -translate-y-1/2 bg-white/40" style={{ left: pos(0) }} title="0" />
        <div
          className="range-marker absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-[color-mix(in_srgb,var(--glow)_45%,transparent)] shadow-[0_0_18px_color-mix(in_srgb,var(--glow)_60%,transparent)]"
          style={{ left: pos(d.p10), width: `calc(${pos(d.p90)} - ${pos(d.p10)})`, minWidth: 6 }}
        />
        <div className="range-marker absolute top-1/2 h-6 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" style={{ left: pos(d.p50) }} />
      </div>
      <div className="flex justify-between text-[12px] font-semibold tabular-nums text-[var(--hero-muted)]">
        <span>{money(d.p10, true)}</span>
        <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--hero-muted)]/70">{t.simulate.result.rangeLegend}</span>
        <span>{money(d.p90, true)}</span>
      </div>
    </div>
  );
}

export function ResultHero({
  t,
  name,
  verdict,
  delta,
  hourly,
  hasSerious,
  money,
  num,
}: {
  t: Dict;
  name: string;
  verdict: Verdict;
  delta: SimulatedDelta;
  hourly: { baseline: HourRow[]; scenario: HourRow[] };
  hasSerious: boolean;
  money: (n: number, signed?: boolean) => string;
  num: (n: number) => string;
}) {
  const s = t.simulate.result;
  const tone = verdict === "likely_better" ? "better" : verdict === "likely_worse" ? "worse" : "unsure";
  const Arrow = verdict === "likely_better" ? ArrowUpRight : verdict === "likely_worse" ? ArrowDownRight : Minus;
  const shown = useCountUp(delta.p50);
  const points = useMemo(() => cumulativeDifference(hourly.baseline, hourly.scenario), [hourly]);
  const flat = delta.p10 === delta.p90;

  return (
    <section className="glow-card relative isolate overflow-hidden rounded-card p-6 sm:p-8" data-tone={tone} aria-label={s.verdicts[verdict]}>
      <div className="glow-grid" aria-hidden />
      <div className="glow-halo" aria-hidden />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-muted)]">{fill(s.eyebrow, { name })}</p>
        <SourceBadge source="simulated" t={t} />
      </div>
      <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[30px]">{s.verdicts[verdict]}</h2>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-end">
        <div>
          <p className="text-[13px] font-bold text-[var(--hero-muted)]">{s.likelyChange}</p>
          <p className="flex items-center gap-3 text-[52px] font-extrabold leading-none tracking-[-0.045em] tabular-nums sm:text-[60px]">
            <span aria-hidden>{money(Math.round(shown), true)}</span>
            <span className="sr-only">{money(delta.p50, true)}</span>
            <span
              className="glow-arrow grid h-9 w-9 place-items-center rounded-full bg-[color-mix(in_srgb,var(--glow)_30%,transparent)] text-[color-mix(in_srgb,var(--glow)_55%,#fff)] shadow-[0_0_20px_color-mix(in_srgb,var(--glow)_50%,transparent)]"
              aria-hidden
            >
              <Arrow className="h-5 w-5" strokeWidth={2.6} />
            </span>
          </p>
          <p className="mt-1 text-[14px] font-bold text-[var(--hero-muted)]">{s.perWeek}</p>
          <div className="mt-5 max-w-sm">
            {flat ? <p className="text-[13px] text-[var(--hero-muted)]">{s.rangeFlat}</p> : <RangeBand d={delta} money={money} t={t} />}
            {!flat && <p className="mt-1 text-[12px] text-[var(--hero-muted)]/80">{s.rangeHelp}</p>}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--hero-muted)]/80">{s.buildUp}</p>
          <LineChart points={points} t={t} />
          <p className="mt-2 text-[11.5px] text-[var(--hero-muted)]/70">{s.buildUpHelp}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-[1fr_auto] sm:items-center">
        <p className="text-[13.5px] leading-relaxed text-[var(--hero-muted)]">{fill(s.probability, { p: num(delta.probabilityPositive * 100) })}</p>
        {hasSerious && (
          <p className="flex items-start gap-2 rounded-[12px] bg-white/10 px-3 py-2 text-[13px] font-bold text-white">
            <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {s.seriousFirst}
          </p>
        )}
      </div>
    </section>
  );
}
