import type { cafeHourly } from "@platform/engines";
import { fill, type Dict, type Lang } from "@/i18n";
import { makeFmt } from "@/lib/simulate/fmt";
import { SourceBadge } from "@/components/ui/source-badge";

const BAD = "bg-[#b4452f] dark:bg-[#f08a72]";
const GOOD = "bg-[var(--src-verified)]";

/**
 * Ranked "tornado" bars: for each lever, how far monthly profit moves when it is pushed down (one end)
 * and up (the other end), around today's profit in the middle. Server-renderable, no client code.
 */
export function Tornado({ t, lang, result }: { t: Dict; lang: Lang; result: cafeHourly.SensitivityResult }) {
  const s = t.risks.sensitivity;
  const f = makeFmt(lang, result.currency);
  const max = Math.max(1, ...result.items.flatMap((i) => [Math.abs(i.changeAtLow), Math.abs(i.changeAtHigh)]));
  const shockLabel = (i: cafeHourly.SensitivityItem, side: "low" | "high") => {
    const lever = s.levers[i.key];
    if (i.shock.kind === "range") {
      const v = side === "low" ? i.shock.low : i.shock.high;
      const txt = i.key === "waitPatience" ? `${f.num(v, 1)} min` : f.pct(v);
      return `${lever?.[side] ?? side} (${txt})`;
    }
    return lever?.[side] ?? side;
  };
  return (
    <div>
      <ol className="grid gap-4">
        {result.items.map((i) => {
          const sides = [
            { side: "low" as const, change: i.changeAtLow },
            { side: "high" as const, change: i.changeAtHigh },
          ];
          return (
            <li key={i.key}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-bold">{s.levers[i.key]?.name ?? i.key}</span>
                <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
                  {s.inputFrom} <SourceBadge source={i.inputSource} t={t} className="h-5 px-2 text-[11px]" />
                </span>
              </div>
              {/* Centre line = today's profit; bars grow left for losses and right for gains. */}
              <div className="relative grid grid-cols-2 gap-0" aria-hidden>
                <div className="flex h-5 justify-end border-r-2 border-foreground/40">
                  {sides.filter((x) => x.change < 0).map((x) => (
                    <div key={x.side} className={`h-full rounded-l-full ${BAD}`} style={{ width: `${(Math.abs(x.change) / max) * 100}%` }} />
                  ))}
                </div>
                <div className="flex h-5 justify-start">
                  {sides.filter((x) => x.change > 0).map((x) => (
                    <div key={x.side} className={`h-full rounded-r-full ${GOOD}`} style={{ width: `${(x.change / max) * 100}%` }} />
                  ))}
                </div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2 text-[12px] tabular-nums">
                {[...sides].sort((a, b) => a.change - b.change).map((x, k) => (
                  <span key={x.side} className={k === 0 ? "text-left" : "text-right"}>
                    <span className="font-bold">{f.money(x.change, true)}</span> <span className="text-muted-foreground">· {shockLabel(i, x.side)}</span>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      {result.flat.length > 0 && (
        <p className="mt-4 text-[12.5px] text-muted-foreground">
          {fill(s.flat, { list: result.flat.map((k) => (s.levers[k]?.name ?? k).toLowerCase()).join(", ") })}
        </p>
      )}
    </div>
  );
}
