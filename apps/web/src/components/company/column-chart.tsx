import { cn } from "@/lib/cn";

export interface Series {
  name: string;
  color: string;
}

/** A round step that gives at most 4 gridlines. */
export function niceTop(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 4, step: 1 };
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw && (s >= 10 || Number.isInteger(s))) ?? 10 * p);
  return { top: Math.ceil(max / step) * step, step };
}

/** Columns over time, one or two series. Hover or focus a column for its numbers; the table below has them all. */
export function ColumnChart({ title, badge, series, points, format, axis, tableLabel, firstColumn }: {
  title: string;
  badge: React.ReactNode;
  series: Series[];
  points: Array<{ label: string; short: string; values: number[] }>;
  format: (n: number) => string;
  axis: (n: number) => string;
  tableLabel: string;
  firstColumn: string;
}) {
  const { top, step } = niceTop(Math.max(0, ...points.flatMap((p) => p.values)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-extrabold">{title}</h2>
        {badge}
      </div>
      {series.length > 1 && (
        <ul className="mt-2 flex gap-4 text-[13px] font-semibold">
          {series.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px]" style={{ background: s.color }} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div className="relative h-[170px] text-right text-[12px] tabular-nums text-muted-foreground" aria-hidden>
          <span className="invisible">{axis(top)}</span>
          {ticks.map((v) => (
            <span key={v} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(v / top) * 100}%` }}>{axis(v)}</span>
          ))}
        </div>
        <div className="relative h-[170px]">
          {ticks.map((v) => (
            <span key={v} className="absolute inset-x-0 h-px bg-[var(--border-strong)]" style={{ bottom: `${(v / top) * 100}%` }} aria-hidden />
          ))}
          <ul className="relative flex h-full">
            {points.map((p, i) => {
              const said = `${p.label}: ${series.map((s, k) => (series.length > 1 ? `${s.name} ` : "") + format(p.values[k] ?? 0)).join(", ")}`;
              return (
                <li key={p.label} tabIndex={0} aria-label={said} className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-[6px] outline-none hover:bg-muted focus-visible:bg-muted">
                  {p.values.map((v, k) => (
                    <span key={k} className="w-full max-w-[24px] rounded-t-[4px]" style={{ height: `${(v / top) * 100}%`, background: series[k]?.color, flex: "0 1 38%" }} aria-hidden />
                  ))}
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-[12px] bg-[var(--card-solid)] px-3 py-2 text-[12.5px] shadow-[0_8px_24px_rgb(0_0_0/.25),inset_0_0_0_1px_var(--border-strong)] group-hover:block group-focus-visible:block",
                      i < points.length / 3 ? "left-0" : i >= (points.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                  >
                    <span className="block text-muted-foreground">{p.label}</span>
                    {series.map((s, k) => (
                      <span key={s.name} className="flex items-center gap-1.5">
                        <span className="h-[3px] w-3 rounded-full" style={{ background: s.color }} />
                        <strong>{format(p.values[k] ?? 0)}</strong> {s.name}
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <span />
        <div className="mt-2 flex text-center text-[12px] text-muted-foreground" aria-hidden>
          {points.map((p, i) => (
            // Twelve week labels run into each other, so every other one is dropped.
            <span key={p.label} className="min-w-0 flex-1 whitespace-nowrap"><span className={cn(points.length > 6 && i % 2 === 0 && "invisible")}>{p.short}</span></span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-[13px]">
        <summary className="w-fit cursor-pointer font-bold text-accent-ink">{tableLabel}</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-1.5">{firstColumn}</th>
              {series.map((s) => <th key={s.name} scope="col" className="py-1.5 text-right">{s.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.label} className="border-b border-border last:border-0">
                <td className="py-1.5">{p.label}</td>
                {p.values.map((v, k) => <td key={k} className="py-1.5 text-right">{format(v)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
