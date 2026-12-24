"use client";
import { useRef, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { addMoneyAction, addReviewAction, deleteMoneyAction, deleteReviewAction, type CompanyResult } from "@/app/company/actions";
import { StarPicker } from "./stars";
import { textareaClass } from "./review-form";

type C = Dict["company"];

function useSave(c: C, invalid: string) {
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (job: () => Promise<CompanyResult>, done?: () => void) =>
    start(async () => {
      const r = await job().catch((): CompanyResult => ({ ok: false, error: "failed" }));
      setErr(r.ok ? null : r.error === "invalid" ? invalid : r.error === "sample" ? c.sampleSave : c.failed);
      if (r.ok) done?.();
    });
  return { err, pending, run };
}

const Err = ({ text }: { text: string | null }) => (text ? <p role="alert" className="text-[14px] font-bold text-[var(--chart-loss)]">{text}</p> : null);

export function MoneyForm({ c, companyId, today, currency }: { c: C; companyId: string; today: string; currency: string }) {
  const { err, pending, run } = useSave(c, c.invalid);
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      run(() => addMoneyAction(companyId, form), () => ref.current?.reset());
    }}>
      <h3 className="text-[14px] font-extrabold">{c.addMoney}</h3>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="m-type">{c.type}</Label><Select id="m-type" name="direction" defaultValue="out"><option value="out">{c.out}</option><option value="in">{c.in}</option></Select></div>
        <div><Label htmlFor="m-amount">{c.amount} ({currency})</Label><Input id="m-amount" name="amount" inputMode="decimal" autoComplete="off" required /></div>
        <div><Label htmlFor="m-label">{c.label}</Label><Input id="m-label" name="label" maxLength={120} placeholder={c.labelExample} required /></div>
        <div><Label htmlFor="m-day">{c.date}</Label><Input id="m-day" name="day" type="date" defaultValue={today} max={today} required /></div>
      </div>
      <Err text={err} />
      <Button type="submit" disabled={pending} className="w-fit"><Plus className="h-4 w-4" aria-hidden />{c.add}</Button>
    </form>
  );
}

export function ManualReviewForm({ c, companyId }: { c: C; companyId: string }) {
  const { err, pending, run } = useSave(c, c.invalidReview);
  const [rating, setRating] = useState<number | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  return (
    <details>
      <summary className="w-fit cursor-pointer text-[13.5px] font-bold text-accent-ink">{c.addReview}</summary>
      <form ref={ref} className="mt-3 grid gap-3" onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(() => addReviewAction(companyId, form), () => { ref.current?.reset(); setRating(null); });
      }}>
        <StarPicker legend={c.ratingLabel} labels={[1, 2, 3, 4, 5].map((n) => fill(c.stars, { n }))} value={rating} onChange={setRating} />
        <div><Label htmlFor="r-name">{c.who}</Label><Input id="r-name" name="name" maxLength={120} /></div>
        <div><Label htmlFor="r-body">{c.words}</Label><textarea id="r-body" name="body" rows={3} maxLength={2000} className={textareaClass} /></div>
        <Err text={err} />
        <Button type="submit" disabled={pending || rating === null} className="w-fit">{c.add}</Button>
      </form>
    </details>
  );
}

export function RemoveButton({ c, kind, id, what }: { c: C; kind: "money" | "review"; id: string; what: string }) {
  const { err, pending, run } = useSave(c, c.failed);
  return (
    <span className="inline-flex items-center gap-2">
      <Err text={err} />
      <button type="button" disabled={pending} onClick={() => run(() => (kind === "money" ? deleteMoneyAction(id) : deleteReviewAction(id)))} aria-label={`${c.remove}: ${what}`} title={c.remove}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40">
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </span>
  );
}
