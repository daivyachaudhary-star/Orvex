"use client";
import { useEffect, useId, useRef, useState } from "react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { PriceChartData } from "@/lib/chronos/types";
import { SourceBadge } from "@/components/ui/source-badge";

/** Round step for about `count` gridlines across `span`: 1, 2 or 5 times a power of ten. */
function niceStep(span: number, count = 4) {
  const raw = span / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

const H = 240;
const M = { top: 34, right: 14, bottom: 30, left: 58 };

/**
 * Weekly profit change against today across a row of price changes. The p10–p90 band is shaded and the most
 * likely value is the line, so it never reads as one promised outcome. Every point is engine output.
 * Plain SVG, no chart library. Draws in once: the band sweeps open, the line draws, then the markers drop in.
 */
export function PriceChart({ data, t, lang }: { data: PriceChartData; t: Dict; lang: Lang }) {
  const c = t.chronos.chart;
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = data.points;
  if (pts.length < 3) return null;
  const locale = LOCALE[lang];
  const money = (v: number, signed = true) => {
    const r = Math.round(v);
    let s: string;
    try {
      s = new Intl.NumberFormat(locale, { style: "currency", currency: data.currency, maximumFractionDigits: 0 }).format(Math.abs(r));
    } catch {
      s = `${Math.abs(r).toLocaleString(locale)} ${data.currency}`.trim();
    }
    return signed ? `${r > 0 ? "+" : r < 0 ? "−" : ""}${s}` : s;
  };
  const pct = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;

  const x0 = pts[0]!.percent;
  const x1 = pts.at(-1)!.percent;
  const lo = Math.min(0, ...pts.map((p) => p.p10));
  const hi = Math.max(0, ...pts.map((p) => p.p90));
  const step = niceStep(hi - lo);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.ceil(hi / step) * step || step;
  const iw = w - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (p: number) => M.left + ((p - x0) / (x1 - x0 || 1)) * iw;
  const y = (v: number) => M.top + (1 - (v - yMin) / (yMax - yMin || 1)) * ih;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Math.round(v));
  const xTicks = pts.map((p) => p.percent).filter((p) => p % 10 === 0 || p === x0 || p === x1);

  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.percent).toFixed(1)},${y(p.p50).toFixed(1)}`).join(" ");
  const band = [
    ...pts.map((p, i) => `${i ? "L" : "M"}${x(p.percent).toFixed(1)},${y(p.p90).toFixed(1)}`),
    ...[...pts].reverse().map((p) => `L${x(p.percent).toFixed(1)},${y(p.p10).toFixed(1)}`),
    "Z",
  ].join(" ");

  const marks = data.discussed
    .map((d) => ({ ...d, pt: pts.find((p) => p.percent === d.percent) }))
    .filter((d): d is typeof d & { pt: NonNullable<typeof d.pt> } => Boolean(d.pt));
  const main = marks.at(-1);
  const title = data.scope === "part" ? fill(c.titlePart, { share: data.sharePercent }) : c.title;
  const aria = main
    ? fill(c.aria, { min: pct(x0), max: pct(x1), p: pct(main.percent), v: money(main.pt.p50), lo: money(main.pt.p10), hi: money(main.pt.p90) })
    : fill(c.aria, { min: pct(x0), max: pct(x1), p: "", v: "", lo: "", hi: "" });
  // Keep a marker label inside the plot.
  const labelX = (px: number) => Math.min(w - M.right - 4, Math.max(M.left + 4, px));
  const anchor = (px: number) => (px > w - M.right - 70 ? "end" : px < M.left + 70 ? "start" : "middle");

  return (
    <figure className="grid min-w-0 gap-2 rounded-[14px] bg-[color-mix(in_srgb,var(--card-solid)_92%,transparent)] px-3 pb-3 pt-3.5 shadow-[inset_0_0_0_1px_var(--border)] sm:px-4">
      <figcaption className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-bold">{title}</span>
        <SourceBadge source="simulated" t={t} />
      </figcaption>
      <p className="text-[12px] font-semibold text-muted-foreground">
        {c.yLabel} ({data.currency})
      </p>
      <div ref={box} className="w-full min-w-0">
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="none" role="img" aria-label={aria} className="block overflow-visible">
          <defs>
            <clipPath id={`pc${id}`}>
              <rect x={M.left} y={0} width={iw} height={H} />
            </clipPath>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={w - M.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border)"} strokeWidth={v === 0 ? 1.5 : 1} strokeDasharray={v === 0 ? "4 4" : undefined} />
              <text x={M.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize="11" fontWeight="600" fill="var(--muted-foreground)" className="tabular-nums">
                {money(v)}
              </text>
            </g>
          ))}
          {xTicks.map((p) => (
            <text key={p} x={x(p)} y={H - M.bottom + 18} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--muted-foreground)" className="tabular-nums">
              {pct(p)}
            </text>
          ))}

          <g clipPath={`url(#pc${id})`}>
            <path d={band} fill="color-mix(in srgb, var(--accent) 26%, transparent)" stroke="color-mix(in srgb, var(--accent) 45%, transparent)" strokeWidth="1" className="price-band" />
            <path d={line} pathLength={1} fill="none" stroke="var(--accent-ink)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" className="price-line" />
          </g>

          {/* Today's prices. */}
          <g className="price-mark" style={{ animationDelay: "1.5s" }}>
            <line x1={x(0)} x2={x(0)} y1={M.top - 6} y2={H - M.bottom} stroke="var(--muted-foreground)" strokeWidth="1.2" strokeDasharray="3 4" opacity=".7" />
            <circle cx={x(0)} cy={y(0)} r="4" fill="var(--card-solid)" stroke="var(--muted-foreground)" strokeWidth="1.6" />
            {/* Low down, beside the line, so it never collides with the discussed price's label up top. */}
            <text x={x(0) - 6} y={H - M.bottom - 7} textAnchor="end" fontSize="11.5" fontWeight="700" fill="var(--muted-foreground)">
              {c.now}
            </text>
          </g>

          {/* The price change(s) this answer is about. */}
          {marks.map((m, i) => {
            const px = x(m.percent);
            const last = i === marks.length - 1;
            return (
              <g key={m.percent} className="price-mark" style={{ animationDelay: `${1.7 + i * 0.15}s` }}>
                <line x1={px} x2={px} y1={M.top - 6} y2={H - M.bottom} stroke="var(--accent-ink)" strokeWidth="1.4" opacity={last ? 0.9 : 0.5} />
                <line x1={px} x2={px} y1={y(m.pt.p90)} y2={y(m.pt.p10)} stroke="var(--accent-ink)" strokeWidth="5" strokeLinecap="round" opacity=".28" />
                <circle cx={px} cy={y(m.pt.p50)} r="5.5" fill="var(--accent-ink)" stroke="var(--card-solid)" strokeWidth="2" />
                {(last || (main && Math.abs(px - x(main.percent)) > 110)) && (
                  <text x={labelX(px)} y={M.top - 12} textAnchor={anchor(px)} fontSize="11.5" fontWeight="800" fill="var(--accent-ink)" className="tabular-nums">
                    {pct(m.percent)}: {money(m.pt.p50)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="-mt-1 text-center text-[11.5px] font-semibold text-muted-foreground">{c.xLabel}</p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[3px] w-5 rounded-full bg-[var(--accent-ink)]" aria-hidden />
          {c.line}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-5 rounded-[4px] bg-[color-mix(in_srgb,var(--accent)_26%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,transparent)]" aria-hidden />
          {c.band}
        </span>
      </div>
      <p className="text-[12px] leading-snug text-muted-foreground">{c.note}</p>

      <details className="text-[12.5px]">
        <summary className="cursor-pointer font-bold text-accent-ink">{c.show}</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 pr-2 font-semibold">{c.cols.change}</th>
              <th className="py-1 pr-2 text-right font-semibold">{c.cols.low}</th>
              <th className="py-1 pr-2 text-right font-semibold">{c.cols.likely}</th>
              <th className="py-1 text-right font-semibold">{c.cols.high}</th>
            </tr>
          </thead>
          <tbody>
            {pts.map((p) => (
              <tr key={p.percent} className={marks.some((m) => m.percent === p.percent) ? "font-bold text-accent-ink" : ""}>
                <td className="py-0.5 pr-2">{p.percent === 0 ? c.now : pct(p.percent)}</td>
                <td className="py-0.5 pr-2 text-right">{money(p.p10)}</td>
                <td className="py-0.5 pr-2 text-right">{money(p.p50)}</td>
                <td className="py-0.5 text-right">{money(p.p90)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
