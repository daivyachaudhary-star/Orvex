"use client";
import { useEffect, useRef, useState } from "react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { OutcomeChart as OutcomeData } from "@/lib/chronos/types";
import { SourceBadge } from "@/components/ui/source-badge";

const H = 200;
const M = { top: 26, right: 12, bottom: 26, left: 12 };

/**
 * "What happens", drawn: how the weekly profit change spread over the simulated weeks of one run.
 * Bars count simulated weeks (red side: less profit, green side: more), the 8-in-10 range is shaded,
 * the most likely value is a line and "no change" is the dashed zero. Plain SVG, same run as the text.
 * Bars grow in one after another, then the range and the markers appear.
 */
export function OutcomeChart({ data, t, lang }: { data: OutcomeData; t: Dict; lang: Lang }) {
  const c = t.chronos.outcome;
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bins = data.bins.filter((b) => Number.isFinite(b.from) && Number.isFinite(b.to));
  if (bins.length < 3 || !(data.p90 - data.p10 >= 1)) return null;
  const locale = LOCALE[lang];
  const money = (v: number) => {
    const r = Math.round(v);
    let s: string;
    try {
      s = new Intl.NumberFormat(locale, { style: "currency", currency: data.currency, maximumFractionDigits: 0 }).format(Math.abs(r));
    } catch {
      s = `${Math.abs(r).toLocaleString(locale)} ${data.currency}`.trim();
    }
    return `${r > 0 ? "+" : r < 0 ? "−" : ""}${s}`;
  };

  const lo0 = Math.min(0, data.p10, bins[0]!.from);
  const hi0 = Math.max(0, data.p90, bins.at(-1)!.to);
  const pad = (hi0 - lo0) * 0.04;
  const lo = lo0 - pad;
  const hi = hi0 + pad;
  const iw = w - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (v: number) => M.left + ((v - lo) / (hi - lo || 1)) * iw;
  const top = Math.max(1, ...bins.map((b) => b.runs));
  const base = H - M.bottom;
  const up = Math.round(data.chanceUp * 100);
  const pctText = up === 0 && data.chanceUp > 0 ? "<1" : up === 100 && data.chanceUp < 1 ? ">99" : String(up);
  const px50 = x(data.p50);
  const anchor = px50 > w - M.right - 80 ? "end" : px50 < M.left + 80 ? "start" : "middle";
  const aria = fill(c.aria, { v: money(data.p50), lo: money(data.p10), hi: money(data.p90), p: pctText });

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
          {/* The 8-in-10 range. */}
          <rect x={x(data.p10)} y={M.top} width={Math.max(2, x(data.p90) - x(data.p10))} height={ih} rx="6" fill="color-mix(in srgb, var(--accent) 13%, transparent)" stroke="color-mix(in srgb, var(--accent) 35%, transparent)" strokeDasharray="4 4" className="outcome-band" />
          {bins.map((b, i) => {
            const h = (b.runs / top) * (ih - 6);
            const gain = (b.from + b.to) / 2 > 0;
            return (
              <rect
                key={i}
                x={x(b.from) + 1}
                y={base - h}
                width={Math.max(1, x(b.to) - x(b.from) - 2)}
                height={h}
                rx="2"
                fill={gain ? "color-mix(in srgb, var(--accent) 70%, transparent)" : "color-mix(in srgb, var(--muted-foreground) 38%, transparent)"}
                className="outcome-bar"
                style={{ animationDelay: `${0.15 + i * 0.03}s` }}
              />
            );
          })}
          <line x1={M.left} x2={w - M.right} y1={base} y2={base} stroke="var(--border-strong)" />
          {/* No change. */}
          <g className="price-mark" style={{ animationDelay: "1.2s" }}>
            <line x1={x(0)} x2={x(0)} y1={M.top - 4} y2={base} stroke="var(--muted-foreground)" strokeWidth="1.2" strokeDasharray="3 4" />
            <text x={x(0) + (x(0) > w - 90 ? -6 : 6)} y={base + 17} textAnchor={x(0) > w - 90 ? "end" : "start"} fontSize="11" fontWeight="700" fill="var(--muted-foreground)">
              {c.none}
            </text>
          </g>
          {/* Most likely. */}
          <g className="price-mark" style={{ animationDelay: "1.4s" }}>
            <line x1={px50} x2={px50} y1={M.top - 4} y2={base} stroke="var(--accent-ink)" strokeWidth="2.4" />
            <circle cx={px50} cy={M.top - 4} r="4.5" fill="var(--accent-ink)" stroke="var(--card-solid)" strokeWidth="2" />
            <text x={Math.min(w - M.right, Math.max(M.left, px50))} y={M.top - 13} textAnchor={anchor} fontSize="12" fontWeight="800" fill="var(--accent-ink)" className="tabular-nums">
              {fill(c.likely, { v: money(data.p50) })}
            </text>
          </g>
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[3px] bg-[color-mix(in_srgb,var(--muted-foreground)_38%,transparent)]" aria-hidden />
          {c.less}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[3px] bg-[color-mix(in_srgb,var(--accent)_70%,transparent)]" aria-hidden />
          {c.more}
        </span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span className="h-3 w-5 rounded-[4px] bg-[color-mix(in_srgb,var(--accent)_13%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_35%,transparent)]" aria-hidden />
          {fill(c.range, { lo: money(data.p10), hi: money(data.p90) })}
        </span>
      </div>
      <p className="text-[12px] leading-snug text-muted-foreground">{fill(c.note, { runs: data.runs.toLocaleString(locale) })}</p>
    </figure>
  );
}
