"use client";
import { useState, useTransition } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { Input } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { deleteAllSalesAction } from "./actions";

/** "Delete all recorded sales": opens a panel that says what goes and what stays, and needs a typed word. */
export function DeleteAllSales({ t, rows, first, last }: { t: Dict; rows: number; first: string; last: string }) {
  const w = t.sales.wipe;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ok = typed.trim().toLocaleUpperCase() === w.word.toLocaleUpperCase();
  const danger =
    "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--chart-loss)] px-5 text-[14.5px] font-bold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40";

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn(buttonClass("ghost"), "w-fit text-[var(--chart-loss)]")}>
        <Trash2 className="h-4 w-4" aria-hidden />
        {w.open}
      </button>
    );

  return (
    <section role="dialog" aria-labelledby="wipe-title" className="grid gap-3 rounded-[16px] p-4 shadow-[inset_0_0_0_2px_var(--chart-loss)]">
      <h3 id="wipe-title" className="flex items-center gap-2 text-[16px] font-extrabold">
        <AlertTriangle className="h-5 w-5 text-[var(--chart-loss)]" aria-hidden />
        {w.title}
      </h3>
      <p className="text-[14px]">{fill(w.body, { rows, first, last })}</p>
      <p className="text-[14px] font-bold">{w.warn}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          setErr(null);
          start(async () => {
            const r = await deleteAllSalesAction(typed);
            if (r && !r.ok) setErr(r.error === "confirm" ? fill(w.type, { word: w.word }) : w.failed);
          });
        }}
      >
        <label className="grid w-full max-w-[18rem] gap-1.5 text-[13px] font-bold">
          {fill(w.type, { word: w.word })}
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus aria-describedby="wipe-title" />
        </label>
        <button type="submit" disabled={!ok || pending} className={danger}>
          <Trash2 className="h-4 w-4" aria-hidden />
          {pending ? w.deleting : w.confirm}
        </button>
        <button type="button" onClick={() => { setOpen(false); setTyped(""); setErr(null); }} className={buttonClass("ghost")}>{w.cancel}</button>
      </form>
      {err && <p role="alert" className="text-[13.5px] font-semibold text-[var(--chart-loss)]">{err}</p>}
    </section>
  );
}
