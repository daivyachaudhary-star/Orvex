"use client";
import { useId, useState } from "react";
import type { cafeHourly } from "@platform/engines";
import { fill, type Dict, type Lang } from "@/i18n";
import { makeFmt, type Fmt } from "@/lib/simulate/fmt";
import type { ExplainedBasis } from "@/lib/simulate/run";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";

type Figure = cafeHourly.ExplainedFigure;
type Term = cafeHourly.ExplainTerm;

export function termValue(f: Fmt, t: Dict, term: Term): string {
  switch (term.kind) {
    case "money":
      return f.money(term.value);
    case "money_per_hour":
      return `${f.money(term.value)} ${t.common.perHour}`;
    case "share":
      return f.pct(term.value);
    case "multiplier":
      return `×${f.num(term.value, 2)}`;
    case "count_per_staff_hour":
      return f.num(term.value, 1);
    default:
      return f.num(term.value);
  }
}

function basisText(t: Dict, basis: string | undefined, bases: Record<string, ExplainedBasis>): string | null {
  if (!basis) return null;
  const e = bases[basis];
  return e ? fill(t.simulate.bases[e.code], e.values) : basis;
}

/** The formula, the parts and each part's source, for one figure. Weekly values, as the engine works them out. */
export function ExplainBody({ t, f, figure, bases, p50 }: { t: Dict; f: Fmt; figure: Figure; bases: Record<string, ExplainedBasis>; p50?: number }) {
  const x = t.risks.explain;
  return (
    <div className="grid gap-3 text-[13.5px]">
      <div>
        <div className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground">{x.formulaLabel}</div>
        <p className="mt-0.5 font-semibold">{x.formulas[figure.formula]}</p>
      </div>
      <div>
        <div className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
          {x.inputsLabel} ({x.weekly})
        </div>
        <ul className="mt-1 divide-y divide-border">
          {figure.terms.map((term) => {
            const b = basisText(t, term.basis, bases);
            return (
              <li key={term.key} className="grid grid-cols-[1fr_auto] items-start gap-2 py-2">
                <div>
                  <div className="font-semibold">{x.terms[term.key] ?? term.key}</div>
                  {b && <div className="text-[12px] text-muted-foreground">{t.sources.basis}: {b}</div>}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="font-bold tabular-nums">{termValue(f, t, term)}</span>
                  <SourceBadge source={term.source} t={t} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {p50 !== undefined && (
        <p className="text-[12px] text-muted-foreground">{fill(x.mostLikely, { p50: figure.key === "coversServed" ? f.num(p50) : f.money(p50) })}</p>
      )}
    </div>
  );
}

/** A clickable figure name that opens its explanation underneath. */
export function ExplainToggle({
  t,
  lang,
  currency,
  figure,
  bases,
  p50,
  label,
  className,
}: {
  t: Dict;
  lang: Lang;
  currency: string;
  figure: Figure;
  bases: Record<string, ExplainedBasis>;
  p50?: number;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const f = makeFmt(lang, currency);
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="text-left font-semibold underline decoration-dotted underline-offset-[3px] hover:text-accent-ink"
        title={t.risks.explain.open}
      >
        {label}
      </button>
      {open && (
        <div id={id} className="mt-2 rounded-[14px] bg-muted/70 p-3">
          <ExplainBody t={t} f={f} figure={figure} bases={bases} p50={p50} />
        </div>
      )}
    </div>
  );
}

/** "Your typical month, number by number": every key figure, each opening to its formula and parts. */
export function ExplainList({
  t,
  lang,
  currency,
  figures,
  p50s,
  bases,
}: {
  t: Dict;
  lang: Lang;
  currency: string;
  figures: Record<string, Figure>;
  /** Simulated weekly p50 per figure, for the "most likely vs middle of the range" note. */
  p50s: Record<string, number>;
  bases: Record<string, ExplainedBasis>;
}) {
  const f = makeFmt(lang, currency);
  const [open, setOpen] = useState<string | null>(null);
  const x = t.risks.explain;
  const order = ["revenue", "foodCost", "labourCost", "runningCost", "fixedCosts", "operatingProfit", "coversServed"];
  const month = 52 / 12;
  return (
    <ul className="divide-y divide-border">
      {order.map((k) => {
        const fig = figures[k];
        if (!fig) return null;
        const isOpen = open === k;
        const money = k !== "coversServed";
        return (
          <li key={k} className="py-1">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : k)}
              className={cn("grid w-full grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] px-2 py-2.5 text-left hover:bg-muted", k === "operatingProfit" && "font-extrabold")}
            >
              <span>
                <span className="block text-[14.5px] font-bold">{x.figures[k]}</span>
                <span className="block text-[12px] font-semibold text-accent-ink">{isOpen ? x.close : x.open}</span>
              </span>
              <span className="text-right tabular-nums">
                <span className="block text-[16px] font-extrabold">{money ? f.money(fig.value * month) : f.num(fig.value * month)}</span>
                <span className="block text-[11.5px] font-semibold text-muted-foreground">
                  {x.monthly} · {money ? f.money(fig.value) : f.num(fig.value)} {x.weekly}
                </span>
              </span>
            </button>
            {isOpen && (
              <div className="mx-2 mb-2 rounded-[14px] bg-muted/70 p-3">
                <ExplainBody t={t} f={f} figure={fig} bases={bases} p50={p50s[k]} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
