"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import type { ActualMetric, Outcome } from "@/lib/decisions/types";
import { addDays, weeksBetween } from "@/lib/decisions/compare";
import { longDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { checkInAction } from "../actions";

const FIELDS: Array<{ key: ActualMetric; label: "revenue" | "labourCost" | "customers" | "staffHours"; help: "revenueHelp" | "labourCostHelp" | "customersHelp" | "staffHoursHelp"; money: boolean }> = [
  { key: "revenue", label: "revenue", help: "revenueHelp", money: true },
  { key: "labourCost", label: "labourCost", help: "labourCostHelp", money: true },
  { key: "coversServed", label: "customers", help: "customersHelp", money: false },
  { key: "staffHours", label: "staffHours", help: "staffHoursHelp", money: false },
];

export function CheckIn({
  t,
  lang,
  decisionId,
  startsOn,
  checkInOn,
  todayDate,
  vatLabel,
  currency,
  previous,
}: {
  t: Dict;
  lang: Lang;
  decisionId: string;
  startsOn: string;
  checkInOn: string;
  todayDate: string;
  vatLabel: string;
  currency: string;
  previous: Outcome | null;
}) {
  const s = t.decisions.checkIn;
  const router = useRouter();
  const [open, setOpen] = useState(!previous);
  const [periodEnd, setPeriodEnd] = useState(previous?.periodEnd ?? (todayDate < checkInOn ? todayDate : checkInOn));
  const [entered, setEntered] = useState<"week" | "period">("week");
  const [vat, setVat] = useState(true);
  const [values, setValues] = useState<Record<ActualMetric, string>>({ revenue: "", labourCost: "", coversServed: "", staffHours: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const weeks = weeksBetween(startsOn, periodEnd);
  const enoughTime = weeksBetween(startsOn, todayDate) >= 1;

  if (previous && !open) {
    return (
      <div>
        <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
          {s.correct}
        </Button>
      </div>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const actual: Partial<Record<ActualMetric, number>> = {};
    for (const f of FIELDS) {
      const raw = values[f.key].replace(/\s/g, "").replace(",", ".");
      if (raw !== "") actual[f.key] = Number(raw);
    }
    start(async () => {
      const res = await checkInAction(decisionId, { periodEnd, entered, revenueIncludesVat: vat, actual });
      if (res.ok) {
        setOpen(false);
        router.refresh();
      } else setError(s.errors[res.error] ?? s.errors.invalid!);
    });
  };

  return (
    <Card id="check-in" className="scroll-mt-4 border-l-4 border-accent">
      <div className="mb-4 flex items-start gap-3">
        <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" aria-hidden />
        <div>
          <h2 className="text-[17px] font-extrabold">{s.title}</h2>
          <p className="text-[13.5px] text-muted-foreground">{s.help}</p>
        </div>
      </div>
      {!enoughTime ? (
        <p className="rounded-[12px] bg-muted px-4 py-3 text-[14px] font-semibold">{fill(s.notYet, { date: longDate(lang, addDays(startsOn, 7)) })}</p>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          {todayDate < checkInOn && !previous && (
            <p className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[13.5px] font-semibold text-[var(--src-default)]">{fill(s.early, { date: longDate(lang, checkInOn) })}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
            <div>
              <Label htmlFor="ci-end">{s.periodEnd}</Label>
              <Input id="ci-end" type="date" min={startsOn} max={todayDate} value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} required className="sm:w-[180px]" />
            </div>
            <div>
              <Label>{s.entered}</Label>
              <Segmented
                label={s.entered}
                value={entered}
                onChange={setEntered}
                options={[
                  { value: "week", label: s.enteredWeek },
                  { value: "period", label: fill(s.enteredPeriod, { weeks: weeks.toLocaleString(lang) }) },
                ]}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`ci-${f.key}`}>
                  {s[f.label]}
                  {f.money ? ` (${currency})` : ""}
                </Label>
                <Input
                  id={`ci-${f.key}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  pattern="[0-9 ]*([.,][0-9]+)?"
                />
                <p className="mt-1 text-[12px] text-muted-foreground">{s[f.help]}</p>
                {f.key === "revenue" && (
                  <label className="mt-1.5 flex items-center gap-2 text-[13px] font-semibold">
                    <input type="checkbox" checked={vat} onChange={(e) => setVat(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                    {fill(s.includesVat, { vat: vatLabel })}
                  </label>
                )}
              </div>
            ))}
          </div>
          {error && <p className="text-[13.5px] font-semibold text-[#b4452f] dark:text-[#f08a72]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {previous && (
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                {s.cancel}
              </Button>
            )}
            <Button type="submit" disabled={pending || Object.values(values).every((v) => v.trim() === "")}>
              {pending ? s.saving : s.submit}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

