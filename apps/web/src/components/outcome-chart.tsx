"use client";
import { useEffect, useId, useRef, useState } from "react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { OutcomeChart as OutcomeData } from "@/lib/chronos/types";
import { SourceBadge } from "@/components/ui/source-badge";

const H = 230;
const M = { top: 40, right: 16, bottom: 30, left: 64 };

/** Round step for about `count` ticks across `span`: 1, 2 or 5 times a power of ten. */
function niceStep(span: number, count = 4) {
  const raw = span / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

/**
 * "What happens", drawn like a stock chart: weekly profit today, then after the change. Green when the most
 * likely result goes up, red when it goes down. The 8-in-10 range is shaded around the "after" part.
 * Both levels are the engine's average week (baseline, and baseline + simulated change): no week-to-week
 * wiggles are drawn, because the engine doesn't give any and inventing them would look like a forecast.
 */
export function OutcomeChart({ data, t, lang }: { data: OutcomeData; t: Dict; lang: Lang }) {
  const c = t.chronos.outcome;
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (![data.today, data.p10, data.p50, data.p90].every(Number.isFinite)) return null;
  const locale = LOCALE[lang];
  const money = (v: number, signed = false) => {
    const r = Math.round(v);
    let s: string;
    try {
      s = new Intl.NumberFormat(locale, { style: "currency", currency: data.currency, maximumFractionDigits: 0 }).format(Math.abs(r));
    } catch {
      s = `${Math.abs(r).toLocaleString(locale)} ${data.currency}`.trim();
    }
    return `${r < 0 ? "−" : signed && r > 0 ? "+" : ""}${s}`;
  };

  const today = data.today;
  const end = today + data.p50;
  const lo = today + data.p10;
  const hi = today + data.p90;
  const dir = Math.round(data.p50) > 0 ? "up" : Math.round(data.p50) < 0 ? "down" : "flat";
  const color = dir === "up" ? "var(--chart-gain)" : dir === "down" ? "var(--chart-loss)" : "var(--muted-foreground)";

  const vMin = Math.min(today, lo, end);
  const vMax = Math.max(today, hi, end);
  const step = niceStep(vMax - vMin || Math.abs(today) || 100);
  const yMin = Math.floor((vMin - step * 0.3) / step) * step;
  const yMax = Math.ceil((vMax + step * 0.3) / step) * step;
  const iw = w - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const y = (v: number) => M.top + (1 - (v - yMin) / (yMax - yMin || 1)) * ih;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Math.round(v));

  // Today on the left, a short turn where the change starts, after the change on the right.
  const xL = M.left;
  const xA = M.left + iw * 0.36;
  const xB = M.left + iw * 0.52;
  const xR = M.left + iw;
  const k = (xB - xA) / 2;
  const yT = y(today);
  const yE = y(end);
  const line = `M${xL},${yT} L${xA},${yT} C${xA + k},${yT} ${xB - k},${yE} ${xB},${yE} L${xR},${yE}`;
  const area = `${line} L${xR},${M.top + ih} L${xL},${M.top + ih} Z`;
  const band = `M${xA},${yT} C${xA + k},${yT} ${xB - k},${y(hi)} ${xB},${y(hi)} L${xR},${y(hi)} L${xR},${y(lo)} L${xB},${y(lo)} C${xB - k},${y(lo)} ${xA + k},${yT} ${xA},${yT} Z`;

  const up = Math.round(data.chanceUp * 100);
  const pctText = up === 0 && data.chanceUp > 0 ? "<1" : up === 100 && data.chanceUp < 1 ? ">99" : String(up);
  const aria = fill(c.aria, { from: money(today), to: money(end), v: money(data.p50, true), lo: money(lo), hi: money(hi), p: pctText });
  // Labels sit above the line when it is in the lower part of the plot, below it otherwise.
  const above = (yy: number) => (yy > M.top + 30 ? yy - 10 : yy + 20);

  return (
    <figure className="grid min-w-0 gap-2 rounded-[14px] bg-[color-mix(in_srgb,var(--card-solid)_92%,transparent)] px-3 pb-3 pt-3.5 shadow-[inset_0_0_0_1px_var(--border)] sm:px-4">
      <figcaption className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-bold">{c.title}</span>
        <SourceBadge source="simulated" t={t} />
        <span className="ml-auto rounded-full bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] px-2.5 py-1 text-[12px] font-bold text-accent-ink tabular-nums">
          {fill(c.up, { p: pctText })}
        </span>
      </figcaption>
      <div ref={box} className="w-full min-w-0">
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="none" role="img" aria-label={aria} className="block overflow-visible">
          <defs>
            <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity=".22" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={xR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border)"} strokeDasharray={v === 0 ? "4 4" : undefined} />
              <text x={M.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize="11" fontWeight="600" fill="var(--muted-foreground)" className="tabular-nums">
                {money(v)}
              </text>
            </g>
          ))}
          {/* Where the change starts. */}
          <line x1={xA} x2={xA} y1={M.top - 6} y2={M.top + ih} stroke="var(--muted-foreground)" strokeDasharray="3 4" opacity=".6" />
          <text x={(xL + xA) / 2} y={H - 8} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--muted-foreground)">
            {c.now}
          </text>
          <text x={(xB + xR) / 2} y={H - 8} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--muted-foreground)">
            {c.after}
          </text>

          <path d={band} fill={color} fillOpacity=".14" stroke={color} strokeOpacity=".35" strokeDasharray="4 4" className="outcome-band" />
          <path d={area} fill={`url(#a${id})`} className="outcome-band" />
          <path d={line} pathLength={1} fill="none" stroke={color} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" className="price-line" />

          {/* Start and end values. */}
          <g className="price-mark" style={{ animationDelay: ".3s" }}>
            <circle cx={xL + 3} cy={yT} r="4" fill={color} />
            <text x={xL + 10} y={above(yT)} fontSize="12" fontWeight="700" fill="var(--foreground)" className="tabular-nums">
              {fill(c.perWeek, { v: money(today) })}
            </text>
          </g>
          <g className="price-mark" style={{ animationDelay: "1.5s" }}>
            <circle cx={xR - 3} cy={yE} r="5.5" fill={color} stroke="var(--card-solid)" strokeWidth="2" />
            {/* On narrow screens the label would cross the turn of the line: put it under the line instead. */}
            <text x={xR - 10} y={w < 520 ? Math.min(M.top + ih - 6, yE + 22) : above(yE)} textAnchor="end" fontSize="12.5" fontWeight="800" fill={color} className="tabular-nums">
              {fill(c.perWeek, { v: money(end) })} ({money(data.p50, true)})
            </text>
          </g>
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[3px] w-5 rounded-full" style={{ background: color }} aria-hidden />
          {c.line}
        </span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span className="h-3 w-5 rounded-[4px]" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 35%, transparent)` }} aria-hidden />
          {fill(c.range, { lo: money(lo), hi: money(hi) })}
        </span>
      </div>
      <p className="text-[12px] leading-snug text-muted-foreground">{c.note}</p>
    </figure>
  );
}
