"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Copy, Minus, Plus } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const NAV = "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-card";
import { saveDayAction } from "../actions";

type Counts = Record<string, { sold: number; unsold: number | null }>;
interface Item { id: string; name: string; madeAhead: boolean }

const clamp = (n: number) => Math.max(0, Math.min(100000, Math.round(n)));

/** End-of-day entry: one tile per item. Tap the tile for +1 sold, steppers for leftovers. */
export function EntryTiles(props: {
  t: Dict; day: string; today: string; dayText: string; menu: Item[]; saved: Counts; previous: Counts; prevDay: string; nextDay: string | null;
}) {
  const { t, menu, day } = props;
  const e = t.sales.entry;
  const hasSaved = Object.keys(props.saved).length > 0;
  const blank = (): Counts => Object.fromEntries(menu.map((m) => [m.id, props.saved[m.id] ?? { sold: 0, unsold: null }]));
  const [counts, setCounts] = useState<Counts>(blank);
  const [note, setNote] = useState<string | null>(hasSaved ? (day === props.today ? e.fromTaps : e.existing) : null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const set = (id: string, patch: Partial<Counts[string]>) => setCounts((c) => ({ ...c, [id]: { ...c[id]!, ...patch } }));
  const total = menu.reduce((s, m) => s + (counts[m.id]?.sold ?? 0), 0);

  function copyYesterday() {
    if (Object.keys(props.previous).length === 0) return setNote(e.nothingToCopy);
    setCounts(Object.fromEntries(menu.map((m) => [m.id, props.previous[m.id] ?? { sold: 0, unsold: null }])));
    setNote(e.copied);
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await saveDayAction({ day, rows: menu.map((m) => ({ offeringId: m.id, sold: counts[m.id]!.sold, unsold: m.madeAhead ? counts[m.id]!.unsold : null })) });
      if (res.ok) router.push(`/sales?saved=${day}`);
      else setError(e.error);
    });
  }

  return (
    <div className="mx-auto max-w-3xl pb-24">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link href={`/sales/entry?day=${props.prevDay}`} className={NAV} aria-label={e.prevDay}><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
        <h1 className="text-center text-[22px] font-extrabold tracking-[-0.02em] sm:text-[26px]">{fill(e.title, { day: props.dayText })}</h1>
        {props.nextDay ? (
          <Link href={`/sales/entry?day=${props.nextDay}`} className={NAV} aria-label={e.nextDay}><ChevronRight className="h-4 w-4" aria-hidden /></Link>
        ) : <span className="w-10" />}
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">{e.tapHint}</p>
        <Button variant="ghost" className="h-9 px-3 text-[13.5px]" onClick={copyYesterday}><Copy className="h-3.5 w-3.5" aria-hidden /> {e.copyYesterday}</Button>
      </div>
      {note && <p role="status" className="mb-3 rounded-[12px] bg-accent-soft px-3 py-2 text-[13.5px] font-semibold text-accent-ink">{note}</p>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {menu.map((m) => {
          const c = counts[m.id]!;
          return (
            <li key={m.id} className="glass flex flex-col overflow-hidden rounded-card">
              <button
                type="button"
                onClick={() => set(m.id, { sold: clamp(c.sold + 1) })}
                className={cn("flex min-h-[52px] flex-1 items-start justify-between gap-2 px-3.5 pb-1 pt-3 text-left transition-colors active:bg-accent-soft", c.sold > 0 && "bg-accent-soft/50")}
                aria-label={`${m.name}: ${e.plus}`}
              >
                <span className="text-[14.5px] font-bold leading-tight">{m.name}</span>
                <span className="pt-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">{e.sold}</span>
              </button>
              <div className="flex items-center justify-between gap-1 px-2 pb-2">
                <button type="button" onClick={() => set(m.id, { sold: clamp(c.sold - 1) })} className="grid h-10 w-10 place-items-center rounded-lg bg-muted text-foreground" aria-label={`${m.name}: ${e.minus}`}><Minus className="h-4 w-4" aria-hidden /></button>
                <input
                  inputMode="numeric"
                  aria-label={`${m.name}: ${e.sold}`}
                  value={c.sold}
                  onFocus={(ev) => ev.currentTarget.select()}
                  onChange={(ev) => set(m.id, { sold: clamp(Number(ev.target.value.replace(/\D/g, "")) || 0) })}
                  className="h-10 w-14 rounded-lg bg-transparent text-center text-[22px] font-extrabold tabular-nums outline-none focus-visible:bg-muted"
                />
                <button type="button" onClick={() => set(m.id, { sold: clamp(c.sold + 1) })} className="grid h-10 w-10 place-items-center rounded-lg bg-accent text-on-accent" aria-label={`${m.name}: ${e.plus}`}><Plus className="h-4 w-4" aria-hidden /></button>
              </div>
              {m.madeAhead && (
                <div className="flex items-center justify-between gap-1 border-t border-border px-2 py-1.5" title={e.leftHint}>
                  <span className="pl-1 text-[12px] font-bold text-[var(--src-default)]">{e.left}</span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => set(m.id, { unsold: c.unsold === null ? 0 : clamp(c.unsold - 1) })} className="grid h-8 w-8 place-items-center rounded-lg bg-muted" aria-label={`${m.name}, ${e.left}: ${e.minus}`}><Minus className="h-3.5 w-3.5" aria-hidden /></button>
                    <span className="w-8 text-center text-[16px] font-extrabold tabular-nums" aria-live="polite" aria-label={`${m.name}, ${e.left}`}>{c.unsold ?? "–"}</span>
                    <button type="button" onClick={() => set(m.id, { unsold: c.unsold === null ? 1 : clamp(c.unsold + 1) })} className="grid h-8 w-8 place-items-center rounded-lg bg-muted" aria-label={`${m.name}, ${e.left}: ${e.plus}`}><Plus className="h-3.5 w-3.5" aria-hidden /></button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12.5px] text-muted-foreground">{e.leftHint}</p>

      {/* Sits just above the bottom navigation dock. */}
      <div className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 lg:bottom-5 mx-auto max-w-3xl">
        <div className="glass-rail flex items-center justify-between gap-3 rounded-full py-2 pl-5 pr-2">
          <span className="text-[14px] font-bold tabular-nums">{fill(e.total, { n: total })}</span>
          <div className="flex items-center gap-3">
            {error && <span role="alert" className="text-[13px] font-semibold text-[var(--src-default)]">{error}</span>}
            <Button onClick={save} disabled={pending}>{pending ? e.saving : fill(e.save, { day: props.dayText })}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
