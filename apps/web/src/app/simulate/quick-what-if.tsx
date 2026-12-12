"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import { makeFmt } from "@/lib/simulate/fmt";
import type { SweepKind, SweepResult } from "@/lib/simulate/run";
import type { ScenarioDraft, DayToday } from "@/lib/simulate/scenario";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { SourceBadge } from "@/components/ui/source-badge";
import { sweepWhatIf } from "./actions";

/** Eases a shown number towards its target. Jumps straight there when motion is reduced. */
function useTween(target: number, ms = 380) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  const shown = useRef(target);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      shown.current = target;
      setV(target);
      return;
    }
    from.current = shown.current;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const x = from.current + (target - from.current) * (1 - Math.pow(1 - k, 3));
      shown.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/**
 * A slider for one quick what-if. Every position is simulated by the engine once, up front (one server call per
 * kind), so dragging only switches between real results: nothing is estimated in the browser.
 */
export function QuickWhatIf({
  t,
  lang,
  currency,
  today,
  sample = false,
  onOpen,
}: {
  t: Dict;
  lang: Lang;
  currency: string;
  today: DayToday[];
  sample?: boolean;
  onOpen: (draft: ScenarioDraft, label: string) => void;
}) {
  const q = t.simulate.quick;
  const { money } = makeFmt(lang, currency);
  const [kind, setKind] = useState<SweepKind>("staff");
  const [data, setData] = useState<Partial<Record<SweepKind, SweepResult>>>({});
  const [pos, setPos] = useState<Partial<Record<SweepKind, number>>>({});

  useEffect(() => {
    if (data[kind]) return;
    let live = true;
    sweepWhatIf(kind, sample).then((r) => live && setData((d) => ({ ...d, [kind]: r })));
    return () => {
      live = false;
    };
  }, [kind, sample, data]);

  const r = data[kind];
  const ok = r && r.ok ? r : null;
  const value = ok ? (pos[kind] ?? ok.current) : null;
  const point = ok ? (ok.points.find((p) => p.value === value) ?? ok.points[0]!) : null;
  const shown = useTween(point?.p50 ?? 0);
  const lo = ok ? Math.min(0, ...ok.points.map((p) => p.p10)) : 0;
  const hi = ok ? Math.max(0, ...ok.points.map((p) => p.p90)) : 1;
  const at = (v: number) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  const tone = !point || point.p50 === 0 ? "flat" : point.p10 > 0 ? "up" : point.p90 < 0 ? "down" : point.p50 > 0 ? "maybe-up" : "maybe-down";
  const valueLabel = (v: number) => (kind === "staff" && ok ? fill(q.staffValue, { n: v, from: ok.fromHour }) : fill(q.closeValue, { h: v }));

  const open = () => {
    if (!ok || value === null || value === ok.current) return;
    const wk = today.filter((d): d is Extract<DayToday, { closed: false }> => !d.closed && ["mon", "tue", "wed", "thu", "fri"].includes(d.day));
    const days = wk.map((d) => d.day);
    const openH = Math.min(...wk.map((d) => d.open));
    const closeH = Math.max(...wk.map((d) => d.close));
    const draft: ScenarioDraft =
      kind === "staff"
        ? { kind: "staffing", changes: [{ kind: "set_staff", days, fromHour: ok.fromHour, toHour: closeH, staff: value }] }
        : { kind: "hours", changes: [{ kind: "set_hours", days, closed: false, open: openH, close: value }] };
    onOpen(draft, valueLabel(value));
  };

  return (
    <Card className="quick-what-if">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[17px] font-extrabold tracking-[-0.02em]">
            <SlidersHorizontal className="h-4 w-4 text-accent-ink" aria-hidden /> {q.title}
          </h2>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">{q.help}</p>
        </div>
        <Segmented
          label={q.title}
          value={kind}
          onChange={setKind}
          options={[
            { value: "staff", label: q.staff },
            { value: "close", label: q.close },
          ]}
        />
      </div>

      {!r ? (
        <div className="skeleton h-[148px] rounded-[16px]" aria-busy="true" aria-label={q.loading} />
      ) : !ok ? (
        <p className="text-[14px] text-muted-foreground">{q.unavailable}</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13px] font-bold text-muted-foreground">{q.likely}</p>
              <SourceBadge source="simulated" t={t} />
            </div>
            <p className="quick-number mt-1 text-[44px] font-extrabold leading-none tracking-[-0.04em] tabular-nums" data-tone={tone} aria-live="polite">
              <span aria-hidden>{money(Math.round(shown), true)}</span>
              <span className="sr-only">{money(point!.p50, true)}</span>
            </p>
            <p className="mt-1 text-[13px] font-bold text-muted-foreground">{t.simulate.result.perWeek}</p>
            <p className="mt-2 text-[13px] tabular-nums text-muted-foreground">
              {value === ok.current ? q.today : point!.p10 === point!.p90 ? q.same : fill(q.range, { lo: money(point!.p10, true), hi: money(point!.p90, true) })}
            </p>
          </div>

          <div>
            <p className="mb-2 text-[15px] font-extrabold">{valueLabel(value!)}{value === ok.current ? ` · ${q.today}` : ""}</p>
            <input
              type="range"
              className="quick-range w-full"
              min={ok.points[0]!.value}
              max={ok.points[ok.points.length - 1]!.value}
              step={1}
              value={value!}
              onChange={(e) => setPos((p) => ({ ...p, [kind]: Number(e.target.value) }))}
              aria-label={kind === "staff" ? q.staff : q.close}
              aria-valuetext={valueLabel(value!)}
            />
            <div className="mt-1 flex justify-between text-[11.5px] font-bold tabular-nums text-muted-foreground">
              <span>{ok.points[0]!.value}</span>
              <span>{ok.points[ok.points.length - 1]!.value}</span>
            </div>
            {/* The range on one scale for every position, so you can see it move. */}
            <div className="relative mt-3 h-6" aria-hidden>
              <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--border-strong)]" />
              <div className="absolute top-0 h-6 w-px bg-foreground/40" style={{ left: at(0) }} />
              <div className="quick-band absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full" data-tone={tone} style={{ left: at(point!.p10), width: `calc(${at(point!.p90)} - ${at(point!.p10)})`, minWidth: 6 }} />
              <div className="quick-mid absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" style={{ left: at(point!.p50) }} />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-muted-foreground">{q.note}</p>
              <button
                type="button"
                onClick={open}
                disabled={value === ok.current}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-accent-ink hover:underline underline-offset-[3px] disabled:opacity-40 disabled:no-underline"
              >
                {q.open} <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
