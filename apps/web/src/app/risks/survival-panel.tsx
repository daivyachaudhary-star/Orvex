"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { fill, type Dict, type Lang } from "@/i18n";
import { makeFmt } from "@/lib/simulate/fmt";
import { Button, buttonClass } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { survivalAction, type SurvivalResponse } from "./actions";

type Ok = Extract<SurvivalResponse, { ok: true }>["result"];

export function SurvivalPanel({
  t,
  lang,
  currency,
  initial,
  rentKnown,
  cashKnown,
  initialAsk,
}: {
  t: Dict;
  lang: Lang;
  currency: string;
  initial: Ok;
  rentKnown: boolean;
  cashKnown: boolean;
  initialAsk: { salesDropPct: number; rentRisePct: number };
}) {
  const s = t.risks.survival;
  const f = makeFmt(lang, currency);
  const [drop, setDrop] = useState(initialAsk.salesDropPct);
  const [rise, setRise] = useState(String(initialAsk.rentRisePct));
  const [res, setRes] = useState<Ok>(initial);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const n = Number(rise.replace(",", ".")) || 0;
      const r = await survivalAction(rentKnown ? { salesDropPct: drop, rentRisePct: n, extraMonthly: null } : { salesDropPct: drop, rentRisePct: null, extraMonthly: n });
      setFailed(!r.ok);
      if (r.ok) setRes(r.result);
    });

  const sp = res.stressed.operatingProfit;
  const rw = res.runwayMonths;
  const months = (m: number) => f.num(m, 1);

  return (
    <div className="grid gap-5">
      <form
        className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <div>
          <Label htmlFor="drop">
            {s.salesDrop}: <span className="text-foreground">{drop}%</span>
          </Label>
          <input id="drop" type="range" min={0} max={60} step={5} value={drop} onChange={(e) => setDrop(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
        </div>
        <div>
          <Label htmlFor="rise">{rentKnown ? s.rentRise : s.extraCost}</Label>
          <div className="flex items-center gap-2">
            <Input id="rise" inputMode="decimal" value={rise} onChange={(e) => setRise(e.target.value)} />
            <span className="whitespace-nowrap text-[14px] font-semibold text-muted-foreground">{rentKnown ? "%" : currency}</span>
          </div>
          {!rentKnown && <p className="mt-1 text-[12px] text-muted-foreground">{s.rentMissingHint} <Link href="/profile/edit/rent_monthly" className="font-bold text-accent-ink hover:underline">{s.addRent}</Link></p>}
          {rentKnown && res.rentRise > 0 && <p className="mt-1 text-[12px] text-muted-foreground">{fill(s.rentRiseIs, { v: f.money(res.rentRise) })}</p>}
        </div>
        <Button type="submit" disabled={pending}>{pending ? s.running : s.run}</Button>
      </form>
      {failed && <p className="text-[13.5px] font-semibold text-[var(--src-default)]">{t.risks.errors.failed}</p>}

      <div className={`grid gap-3 sm:grid-cols-2 ${pending ? "opacity-60" : ""}`}>
        <div className="rounded-[16px] bg-muted p-4">
          <div className="text-[12.5px] font-bold text-muted-foreground">{s.todayProfit}</div>
          <div className="text-[22px] font-extrabold tabular-nums">{f.money(res.today.operatingProfit.p50)}</div>
          <div className="text-[12px] text-muted-foreground">{fill(s.range, { lo: f.money(res.today.operatingProfit.p10), hi: f.money(res.today.operatingProfit.p90) })}</div>
        </div>
        <div className="rounded-[16px] bg-muted p-4">
          <div className="text-[12.5px] font-bold text-muted-foreground">{s.stressedProfit}</div>
          <div className={`text-[22px] font-extrabold tabular-nums ${sp.p50 < 0 ? "text-[#b4452f] dark:text-[#f08a72]" : ""}`}>{f.money(sp.p50)}</div>
          <div className="text-[12px] text-muted-foreground">{fill(s.range, { lo: f.money(sp.p10), hi: f.money(sp.p90) })}</div>
          <div className="mt-1 text-[12px] font-semibold">{fill(s.chanceLoss, { p: f.pct(res.stressed.probabilityLoss) })}</div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="text-[14px] font-extrabold">{s.breakEven}</h3>
          <div className="text-[20px] font-extrabold tabular-nums">{f.money(res.breakEvenRevenueMonthly)}</div>
          <p className="text-[12px] text-muted-foreground">{s.breakEvenHelp}</p>
          <p className="mt-1 text-[13px] font-semibold">{res.salesCushion > 0 ? fill(s.cushion, { p: f.pct(res.salesCushion) }) : s.cushionNone}</p>
        </div>
        <div>
          <h3 className="text-[14px] font-extrabold">{s.runwayTitle}</h3>
          {!cashKnown || rw === null ? (
            <>
              <p className="text-[13px] text-muted-foreground">{s.runwayMissing}</p>
              <Link href="/profile/edit/cash_reserves" className={buttonClass("ghost", "mt-2 h-9 px-4 text-[13px]")}>{s.addCash}</Link>
            </>
          ) : rw.likely !== null ? (
            <p className="text-[14px] font-semibold">{fill(s.runwayLine, { m: months(rw.likely), w: months(rw.worst ?? rw.likely) })}</p>
          ) : rw.worst !== null ? (
            <p className="text-[14px] font-semibold">{fill(s.runwayWorstOnly, { w: months(rw.worst) })}</p>
          ) : (
            <p className="text-[14px] font-semibold">{s.runwayFine}</p>
          )}
        </div>
      </div>
      <p className="text-[12px] text-muted-foreground">{s.simulatedNote}</p>
    </div>
  );
}
