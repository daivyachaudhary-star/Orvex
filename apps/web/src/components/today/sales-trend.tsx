"use client";
import { useId, useState } from "react";
import { fill, type Dict, type Lang } from "@/i18n";
import type { TrendDay } from "@/lib/today/build";
import { makeFmt } from "@/lib/simulate/fmt";
import { formatDay } from "@/lib/sales/labels";
import { Segmented } from "@/components/ui/segmented";

const W = 640;
const H = 210;
const PAD = { l: 52, r: 12, t: 12, b: 28 };

/**
 * Money in per day for the last week or month, drawn as a line over a soft area. A day with nothing
 * recorded breaks the line (and gets a hollow dot on the floor): it is never drawn as zero.
 */
export function SalesTrend({ t, lang, currency, trend }: { t: Dict; lang: Lang; currency: string; trend: TrendDay[] }) {
  const s = t.today.look;
  const f = makeFmt(lang, currency);
  const gid = useId().replace(/:/g, "");
  const [range, setRange] = useState<"week" | "month">("week");
  const days = range === "week" ? trend.slice(-7) : trend;
  const rec = days.filter((d) => d.recorded);
  const money = rec.some((d) => d.revenue !== null);
  const val = (d: TrendDay) => (money ? (d.revenue ?? 0) : d.units);
  const total = rec.reduce((a, d) => a + (d.revenue ?? 0), 0);
  const units = rec.reduce((a, d) => a + d.units, 0);
  const max = Math.max(1, ...rec.map(val)) * 1.12;
  const avg = rec.length ? rec.reduce((a, d) => a + val(d), 0) / rec.length : null;
  const x = (i: number) => PAD.l + (days.length === 1 ? 0 : (i / (days.length - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const floor = H - PAD.b;
  const fmtV = (v: number) => (money ? f.money(v) : f.num(v));

  // Runs of consecutive recorded days: each becomes its own line and area.
  const runs: number[][] = [];
  days.forEach((d, i) => {
    if (!d.recorded) return;
    const last = runs.at(-1);
    if (last && last.at(-1) === i - 1) last.push(i);
    else runs.push([i]);
  });
  const step = range === "week" ? 1 : 7;
  const ticks = days.map((_, i) => i).filter((i) => (days.length - 1 - i) % step === 0);

  return (
    <div className="grid h-full gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-extrabold">{s.trendTitle}</h2>
        <Segmented<"week" | "month"> label={s.trendTitle} value={range} onChange={setRange} options={[{ value: "week", label: s.week }, { value: "month", label: s.month }]} />
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <Figure dot="var(--foreground)" label={s.moneyIn} value={money ? f.money(total) : "–"} />
        <Figure label={s.itemsLabel} value={f.num(units)} />
        <p className="self-end text-[12.5px] text-muted-foreground">{fill(s.recorded, { n: rec.length, total: days.length })}</p>
      </div>
      {rec.length === 0 ? (
        <p className="grid min-h-[160px] place-items-center rounded-[14px] border border-dashed border-border px-4 text-center text-[14px] text-muted-foreground">{s.trendEmpty}</p>
      ) : (
        <figure className="m-0">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${s.trendTitle}: ${fill(s.recorded, { n: rec.length, total: days.length })}`}>
            <defs>
              <linearGradient id={`area-${gid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--foreground)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((p) => (
              <g key={p}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(max * p / 1.12)} y2={y(max * p / 1.12)} stroke="var(--border)" strokeDasharray="3 4" />
                <text x={PAD.l - 8} y={y(max * p / 1.12) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">{fmtV((max / 1.12) * p)}</text>
              </g>
            ))}
            {avg !== null && (
              <g>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(avg)} y2={y(avg)} stroke="var(--muted-foreground)" strokeDasharray="6 5" strokeWidth="1.2" />
                <text x={W - PAD.r} y={y(avg) - 5} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">{s.avg} {fmtV(avg)}</text>
              </g>
            )}
            {runs.map((r) => {
              const pts = r.map((i) => `${x(i)},${y(val(days[i]!))}`).join(" ");
              return (
                <g key={r[0]}>
                  {r.length > 1 && <polygon points={`${x(r[0]!)},${floor} ${pts} ${x(r.at(-1)!)},${floor}`} fill={`url(#area-${gid})`} />}
                  <polyline points={pts} fill="none" stroke="var(--foreground)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
                </g>
              );
            })}
            {days.map((d, i) =>
              d.recorded ? (
                <circle key={d.day} cx={x(i)} cy={y(val(d))} r={range === "week" ? 4 : 2.6} fill="var(--card-solid)" stroke="var(--foreground)" strokeWidth="2">
                  <title>{`${formatDay(t, lang, d.day)}: ${money ? (d.revenue !== null ? f.money(d.revenue) : "–") : ""} ${fill(s.itemsSoldShort, { n: f.num(d.units) })}`.trim()}</title>
                </circle>
              ) : (
                <circle key={d.day} cx={x(i)} cy={floor} r="3" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.2" strokeDasharray="1.5 1.5">
                  <title>{`${formatDay(t, lang, d.day)}: ${s.notRecorded}`}</title>
                </circle>
              ),
            )}
            {ticks.map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor={i === days.length - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize="11" fill="var(--muted-foreground)">{formatDay(t, lang, days[i]!.day)}</text>
            ))}
          </svg>
          {!money && <figcaption className="mt-1 text-[12px] text-muted-foreground">{s.trendUnits}</figcaption>}
        </figure>
      )}
    </div>
  );
}

function Figure({ dot, label, value }: { dot?: string; label: string; value: string }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} aria-hidden />} {label}
      </p>
      <p className="text-[24px] font-extrabold tracking-[-0.02em] tabular-nums">{value}</p>
    </div>
  );
}
