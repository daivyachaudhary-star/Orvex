"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookmarkCheck, Lock } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import { longDate } from "@/lib/dates";
import type { ScenarioDraft } from "@/lib/simulate/scenario";
import { addDays } from "@/lib/decisions/compare";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { recordDecisionAction } from "../decisions/actions";

const DAYS = ["14", "30", "60", "90"] as const;

/** Shown under a result: pins this prediction as a decision with a check-in date. */
export function RecordDecision({ t, lang, draft, name, todayDate }: { t: Dict; lang: Lang; draft: ScenarioDraft; name: string; todayDate: string }) {
  const s = t.decisions.record;
  const router = useRouter();
  const [title, setTitle] = useState(name);
  const [startsOn, setStartsOn] = useState(todayDate);
  const [days, setDays] = useState<(typeof DAYS)[number]>("30");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await recordDecisionAction(draft, name, { title, note, startsOn, checkInDays: Number(days) });
      if (res.ok) router.push(`/decisions/${res.id}?new=1`);
      else setError(s.errors[res.error] ?? s.errors.invalid!);
    });
  };

  return (
    <Card className="border-l-4 border-accent">
      <form onSubmit={submit} className="grid gap-4">
        <div className="flex items-start gap-3">
          <BookmarkCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" aria-hidden />
          <div>
            <h3 className="text-[17px] font-extrabold">{s.title}</h3>
            <p className="text-[13.5px] text-muted-foreground">{s.help}</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <Label htmlFor="d-title">{s.name}</Label>
            <Input id="d-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="d-start">{s.startsOn}</Label>
            <Input id="d-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
          </div>
        </div>
        <div>
          <Label>{s.checkIn}</Label>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label={s.checkIn} value={days} onChange={setDays} options={DAYS.map((d) => ({ value: d, label: fill(s.checkInDays, { n: d }) }))} />
            {/^\d{4}-\d{2}-\d{2}$/.test(startsOn) && (
              <span className="text-[13.5px] font-semibold text-muted-foreground">{fill(s.checkInOn, { date: longDate(lang, addDays(startsOn, Number(days))) })}</span>
            )}
          </div>
        </div>
        <div>
          <Label htmlFor="d-note">{s.note}</Label>
          <textarea
            id="d-note"
            value={note}
            maxLength={1000}
            rows={2}
            placeholder={s.notePlaceholder}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-control border-0 bg-card px-3 py-2.5 text-[15px] font-medium text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring)]"
          />
        </div>
        {error && <p className="text-[13.5px] font-semibold text-[#b4452f] dark:text-[#f08a72]">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <Lock className="h-3.5 w-3.5" aria-hidden /> {s.pinned}
          </p>
          <Button type="submit" disabled={pending || !title.trim()}>
            <BookmarkCheck className="h-4 w-4" aria-hidden /> {pending ? s.saving : s.submit}
          </Button>
        </div>
      </form>
    </Card>
  );
}
