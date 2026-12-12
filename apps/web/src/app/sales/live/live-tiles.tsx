"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Undo2 } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { Button, buttonClass } from "@/components/ui/button";
import { tapSaleAction } from "../actions";

/** "Enter with each sale": every tap is saved at once, with its time. */
export function LiveTiles({ t, menu, initial }: { t: Dict; menu: Array<{ id: string; name: string }>; initial: Record<string, number> }) {
  const l = t.sales.live;
  const [sold, setSold] = useState<Record<string, number>>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const history = useRef<string[]>([]);
  const name = (id: string) => menu.find((m) => m.id === id)?.name ?? "";
  const total = Object.values(sold).reduce((a, b) => a + b, 0);

  async function tap(id: string, qty: 1 | -1) {
    setSold((s) => ({ ...s, [id]: Math.max(0, (s[id] ?? 0) + qty) }));
    if (qty === 1) history.current.push(id);
    setMsg({ ok: true, text: qty === 1 ? fill(l.added, { name: name(id) }) : fill(l.undone, { name: name(id) }) });
    const res = await tapSaleAction(id, qty);
    if (res.ok) setSold((s) => ({ ...s, [id]: res.sold }));
    else {
      setSold((s) => ({ ...s, [id]: Math.max(0, (s[id] ?? 0) - qty) }));
      if (qty === 1) history.current.pop();
      setMsg({ ok: false, text: l.error });
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-[-0.03em]">{l.title}</h1>
          <p className="text-[13.5px] text-muted-foreground">{l.hint}</p>
        </div>
        <span className="text-[15px] font-extrabold tabular-nums">{fill(l.todayTotal, { n: total })}</span>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {menu.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => tap(m.id, 1)}
              className="flex min-h-[92px] w-full flex-col justify-between rounded-card bg-card p-4 text-left shadow-[inset_0_0_0_1px_var(--border),var(--shadow-card)] transition-transform active:scale-[0.97] active:bg-accent-soft"
            >
              <span className="text-[15px] font-bold leading-tight">{m.name}</span>
              <span className="text-[26px] font-extrabold tabular-nums text-accent-ink">{sold[m.id] ?? 0}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => { const id = history.current.pop(); if (id) tap(id, -1); }}>
          <Undo2 className="h-4 w-4" aria-hidden /> {l.undo}
        </Button>
        <Link href="/sales/entry" className={buttonClass("primary")}>{l.endOfDay}</Link>
      </div>
      {msg && <p role="status" aria-live="polite" className={msg.ok ? "mt-3 text-[13.5px] font-semibold text-muted-foreground" : "mt-3 text-[13.5px] font-semibold text-[var(--src-default)]"}>{msg.text}</p>}
    </div>
  );
}
