"use client";
import { useState, useTransition } from "react";
import type { Dict } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { deleteDayActualAction, saveDayActualAction } from "../actions";

export function DayForm({ t, currency, maxDay, minDay }: { t: Dict; currency: string; maxDay: string; minDay: string }) {
  const b = t.risks.backtest;
  const [day, setDay] = useState(maxDay);
  const [revenue, setRevenue] = useState("");
  const [customers, setCustomers] = useState("");
  const [staff, setStaff] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveDayActualAction({ day, revenueGross: revenue, customers, staff });
          setMsg(r.ok ? { ok: true, text: b.saved } : { ok: false, text: b.invalid });
          if (r.ok) {
            setRevenue("");
            setCustomers("");
            setStaff("");
          }
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor="bt-day">{b.day}</Label>
          <Input id="bt-day" type="date" min={minDay} max={maxDay} value={day} onChange={(e) => setDay(e.target.value)} required />
        </div>
        <div>
          <Label htmlFor="bt-rev">{b.revenue} ({currency})</Label>
          <Input id="bt-rev" inputMode="decimal" value={revenue} onChange={(e) => setRevenue(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="bt-cust">{b.customers}</Label>
          <Input id="bt-cust" inputMode="numeric" value={customers} onChange={(e) => setCustomers(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="bt-staff">{b.staff}</Label>
          <Input id="bt-staff" inputMode="numeric" value={staff} onChange={(e) => setStaff(e.target.value)} />
        </div>
      </div>
      <p className="text-[12.5px] text-muted-foreground">{b.optional}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? b.saving : b.save}</Button>
        {msg && <span role="status" className={`text-[13.5px] font-semibold ${msg.ok ? "text-[var(--src-verified)]" : "text-[var(--src-default)]"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

export function RemoveDay({ label, day }: { label: string; day: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(async () => void (await deleteDayActualAction(day)))} className="text-[12px] font-bold text-accent-ink hover:underline disabled:opacity-50">
      {label}
    </button>
  );
}
