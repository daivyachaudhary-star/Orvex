"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { Dict, Lang } from "@/i18n";
import { DAY_TYPES, type DayHours, type DayType } from "@/lib/onboarding/cafe";
import type { EditKind } from "@/lib/profile/editable";
import type { FactSource } from "@/lib/facts";
import { makeFormatter } from "@/lib/format";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { SourceBadge } from "@/components/ui/source-badge";
import { saveFact } from "./actions";

type HoursDraft = Record<DayType, { open: boolean; from: number; to: number }>;

const parseNum = (s: string): number | null => {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};
const str = (v: unknown) => (typeof v === "number" ? String(v) : "");

function hoursDraft(v: unknown): HoursDraft {
  const h = (v ?? {}) as Partial<Record<DayType, DayHours>>;
  const one = (d: DayHours | undefined) => (!d || d === "closed" ? { open: false, from: 9, to: 17 } : { open: true, from: d.open, to: d.close });
  return { weekday: one(h.weekday), saturday: one(h.saturday), sunday: one(h.sunday) };
}

/** Which onboarding question to reuse for a fact's title and help, if any. */
const ONBOARDING_STEP: Record<string, "hours" | "customers" | "spend" | "revenue" | "staff" | "wage" | "fixed" | "food"> = {
  opening_hours: "hours",
  customers_per_day: "customers",
  avg_spend_gross: "spend",
  revenue_monthly_gross: "revenue",
  staff_on_shift: "staff",
  staff_hourly_cost: "wage",
  fixed_costs_monthly: "fixed",
  food_cost_share: "food",
};

export function FactEditor({
  t,
  lang,
  factKey,
  kind,
  currency,
  initial,
  current,
  back,
}: {
  t: Dict;
  lang: Lang;
  factKey: string;
  kind: EditKind;
  currency: string;
  initial: unknown;
  current: { value: unknown; source: FactSource } | null;
  back: "profile" | "simulate";
}) {
  const e = t.edit;
  const o = t.onboarding;
  const step = ONBOARDING_STEP[factKey];
  const q = step ? { title: o[step].title, help: o[step].help } : e.questions[factKey] ?? { title: t.profile.facts[factKey] ?? factKey, help: "" };
  const fmt = makeFormatter(t, lang, currency);

  const [hours, setHours] = useState<HoursDraft>(() => hoursDraft(initial));
  const pairInit = (initial ?? {}) as { weekday?: unknown; weekend?: unknown; priceChange?: unknown; itemsSoldChange?: unknown };
  const [a, setA] = useState(
    kind === "pair" || kind === "pairInt" ? str(pairInit.weekday) : kind === "priceTest" ? str(pairInit.priceChange) : str(initial),
  );
  const [b, setB] = useState(kind === "pair" || kind === "pairInt" ? str(pairInit.weekend) : kind === "priceTest" ? str(pairInit.itemsSoldChange) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const value = (): unknown => {
    if (kind === "hours")
      return Object.fromEntries(DAY_TYPES.map((d) => [d, hours[d].open ? { open: hours[d].from, close: hours[d].to } : "closed"]));
    if (kind === "pair" || kind === "pairInt") return { weekday: parseNum(a), weekend: parseNum(b) };
    if (kind === "priceTest") return { priceChange: parseNum(a.replace("−", "-")), itemsSoldChange: parseNum(b.replace("−", "-")) };
    return parseNum(a);
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const res = await saveFact(factKey, value(), back);
      // A successful save redirects; only failures come back here.
      if (res && !res.ok) setError(e.errors[res.error] ?? e.errors.failed!);
    });

  const unit =
    kind === "money" || kind === "money0" ? `${currency}${factKey === "staff_hourly_cost" || factKey === "running_cost_per_open_hour" ? ` ${t.common.perHour}` : factKey.endsWith("monthly") || factKey.startsWith("revenue") ? ` ${t.common.perMonth}` : ""}` : kind === "percent" ? "%" : "";

  return (
    <Card className="mx-auto mt-4 max-w-2xl">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">{e.title}</p>
      <h1 className="mt-1 text-[24px] font-extrabold tracking-[-0.02em]">{q.title}</h1>
      {q.help && <p className="mt-1 text-[14.5px] text-muted-foreground">{q.help}</p>}

      {current && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] bg-muted px-3.5 py-2.5 text-[14px]">
          <span className="font-bold text-muted-foreground">{e.now}</span>
          <span className="font-semibold">{fmt.formatFact({ key: factKey, value: current.value })}</span>
          <SourceBadge source={current.source} t={t} />
        </div>
      )}

      <form
        className="mt-5"
        onSubmit={(ev) => {
          ev.preventDefault();
          submit();
        }}
      >
        {kind === "hours" ? (
          <div className="grid gap-3">
            {DAY_TYPES.map((d) => (
              <div key={d} className="grid items-center gap-3 rounded-[14px] bg-muted/60 p-3 sm:grid-cols-[150px_auto_1fr]">
                <span className="text-[14.5px] font-bold">{o.hours[d]}</span>
                <Segmented
                  label={o.hours[d]}
                  value={hours[d].open ? "open" : "closed"}
                  options={[
                    { value: "open", label: o.hours.open },
                    { value: "closed", label: o.hours.closed },
                  ]}
                  onChange={(v) => setHours((h) => ({ ...h, [d]: { ...h[d], open: v === "open" } }))}
                />
                {hours[d].open && (
                  <div className="flex items-center gap-2">
                    <Select aria-label={`${o.hours[d]}: ${o.hours.opens}`} value={hours[d].from} onChange={(ev) => setHours((h) => ({ ...h, [d]: { ...h[d], from: Number(ev.target.value) } }))} className="w-24">
                      {Array.from({ length: 24 }, (_, i) => (
                        <option key={i} value={i}>{`${i}:00`}</option>
                      ))}
                    </Select>
                    <span className="text-muted-foreground">–</span>
                    <Select aria-label={`${o.hours[d]}: ${o.hours.closes}`} value={hours[d].to} onChange={(ev) => setHours((h) => ({ ...h, [d]: { ...h[d], to: Number(ev.target.value) } }))} className="w-24">
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((i) => (
                        <option key={i} value={i}>{`${i}:00`}</option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : kind === "priceTest" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="priceChange">{e.priceTest.priceChange}</Label>
              <div className="flex items-center gap-2">
                <Input id="priceChange" inputMode="decimal" placeholder="10" value={a} onChange={(ev) => setA(ev.target.value)} />
                <span className="text-[14px] font-semibold text-muted-foreground">%</span>
              </div>
            </div>
            <div>
              <Label htmlFor="itemsSoldChange">{e.priceTest.itemsSoldChange}</Label>
              <div className="flex items-center gap-2">
                <Input id="itemsSoldChange" inputMode="decimal" placeholder="-6" value={b} onChange={(ev) => setB(ev.target.value)} />
                <span className="text-[14px] font-semibold text-muted-foreground">%</span>
              </div>
            </div>
            <p className="text-[12.5px] text-muted-foreground sm:col-span-2">{e.priceTest.help}</p>
          </div>
        ) : kind === "pair" || kind === "pairInt" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="weekday">{factKey === "staff_on_shift" ? o.staff.weekday : o.customers.weekday}</Label>
              <Input id="weekday" inputMode={kind === "pairInt" ? "numeric" : "decimal"} value={a} onChange={(ev) => setA(ev.target.value)} />
            </div>
            <div>
              <Label htmlFor="weekend">{factKey === "staff_on_shift" ? o.staff.weekend : o.customers.weekend}</Label>
              <Input id="weekend" inputMode={kind === "pairInt" ? "numeric" : "decimal"} value={b} onChange={(ev) => setB(ev.target.value)} />
            </div>
          </div>
        ) : (
          <div className="max-w-xs">
            <Label htmlFor="value">{t.profile.facts[factKey] ?? factKey}</Label>
            <div className="flex items-center gap-2">
              <Input id="value" inputMode="decimal" value={a} onChange={(ev) => setA(ev.target.value)} />
              {unit && <span className="whitespace-nowrap text-[14px] font-semibold text-muted-foreground">{unit}</span>}
            </div>
          </div>
        )}

        <p className="mt-4 text-[13px] text-muted-foreground">{e.historyKept}</p>
        {error && <p className="mt-3 text-[14px] font-semibold text-[var(--src-default)]">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? o.saving : e.save}
          </Button>
          <Link href={back === "simulate" ? "/simulate" : "/profile"} className={buttonClass("ghost")}>
            {e.cancel}
          </Link>
        </div>
      </form>
    </Card>
  );
}
