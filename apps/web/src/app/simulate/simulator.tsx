"use client";
import { InputBeam } from "@/components/ui/border-beam";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Minus, Play, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { understandChange, type Assumption } from "@/lib/simulate/understand";
import { describeChange } from "@/lib/simulate/describe";
import { fill, type Dict, type Lang } from "@/i18n";
import {
  WEEKDAYS,
  WEEKDAYS_MON_FRI,
  WEEKEND,
  PRICE_PERCENT,
  blankChange,
  draftProblems,
  type ChangeDraft,
  type DayToday,
  type HoursChangeDraft,
  type PriceChangeDraft,
  type Preset,
  type ScenarioDraft,
  type ScenarioKind,
  type Weekday,
} from "@/lib/simulate/scenario";
import type { RunResult } from "@/lib/simulate/run";
import { Button } from "@/components/ui/button";
import { Card, HeroCard } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { simulateDraft } from "./actions";
import { Results } from "./results";
import { RecordDecision } from "./record-decision";
import { QuickWhatIf } from "./quick-what-if";

const STEP_BTN =
  "grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-muted text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-card";
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Does this change open any hour that is closed today? Only then is the owner's own guess useful. */
function opensNewHours(c: HoursChangeDraft, today: DayToday[]): boolean {
  if (c.closed) return false;
  return c.days.some((day) => {
    const d = today.find((x) => x.day === day);
    return !d || d.closed || c.open < d.open || c.close > d.close;
  });
}

export function Simulator({
  t,
  lang,
  currency,
  today,
  presets,
  updated = false,
  todayDate,
  initial = null,
  aiOn = false,
  sample = false,
}: {
  t: Dict;
  lang: Lang;
  currency: string;
  today: DayToday[];
  presets: Preset[];
  updated?: boolean;
  todayDate: string;
  /** A change to start from, e.g. from CHRONOS's "Open in Try a change". Filled in, not run. */
  initial?: { draft: ScenarioDraft; name: string | null } | null;
  /** An AI model answers CHRONOS: offer it when the box below can't read a sentence. */
  aiOn?: boolean;
  /** The sample café: runs on made-up starting numbers, nothing is saved, no decision log. */
  sample?: boolean;
}) {
  const s = t.simulate;
  const [kind, setKind] = useState<ScenarioKind>(initial?.draft.kind ?? "staffing");
  const [drafts, setDrafts] = useState<Record<ScenarioKind, ChangeDraft[]>>(() => ({
    staffing: [blankChange("staffing", today)],
    hours: [blankChange("hours", today)],
    price: [blankChange("price", today)],
    owner: [blankChange("owner", today)],
    ...(initial ? { [initial.draft.kind]: initial.draft.changes } : {}),
  }));
  const [name, setName] = useState<Record<ScenarioKind, string | null>>(() => ({ staffing: null, hours: null, price: null, owner: null, ...(initial?.name ? { [initial.draft.kind]: initial.name } : {}) }));
  const [result, setResult] = useState<{ res: RunResult; draft: ScenarioDraft; name: string } | null>(null);
  const [pending, start] = useTransition();

  const changes = drafts[kind];
  const draft: ScenarioDraft = { kind, changes };
  const problems = draftProblems(draft);
  const setChanges = (next: ChangeDraft[]) => {
    setDrafts((d) => ({ ...d, [kind]: next }));
    setName((n) => ({ ...n, [kind]: null }));
  };
  const update = (i: number, patch: Partial<ChangeDraft>) => setChanges(changes.map((c, j) => (j === i ? ({ ...c, ...patch } as ChangeDraft) : c)));

  const run = (d: ScenarioDraft, label: string) =>
    start(async () => {
      const res = await simulateDraft(d, label, sample);
      setResult({ res, draft: d, name: label });
      requestAnimationFrame(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    });

  const pickPreset = (p: Preset) => {
    const label = fill(s.presets[p.id] ?? p.id, p.values);
    setKind(p.kind);
    setDrafts((d) => ({ ...d, [p.kind]: p.changes.map((c) => ("days" in c ? { ...c, days: [...c.days] } : { ...c })) }));
    setName((n) => ({ ...n, [p.kind]: label }));
    run({ kind: p.kind, changes: p.changes }, label);
  };

  const label = name[kind] ?? s.kinds[kind];

  const fillFromText = (d: ScenarioDraft, text: string) => {
    setKind(d.kind);
    setDrafts((x) => ({ ...x, [d.kind]: d.changes }));
    setName((n) => ({ ...n, [d.kind]: text.trim().slice(0, 120) }));
    requestAnimationFrame(() => document.getElementById("editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="grid gap-4">
      {updated && (
        <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">
          {t.edit.saved}
        </p>
      )}
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.eyebrow}</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{s.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
        <TodayStrip t={t} today={today} />
      </HeroCard>

      <QuickWhatIf
        t={t}
        lang={lang}
        currency={currency}
        today={today}
        sample={sample}
        onOpen={(d, l) => {
          setKind(d.kind);
          setDrafts((x) => ({ ...x, [d.kind]: d.changes }));
          setName((n) => ({ ...n, [d.kind]: l }));
          run(d, l);
        }}
      />

      <ChangeBox t={t} today={today} aiOn={aiOn} onFill={fillFromText} />

      {presets.length > 0 && (
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-[15px] font-extrabold">
            <Sparkles className="h-4 w-4 text-accent-ink" aria-hidden /> {s.presetsTitle}
          </h2>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={pending}
                onClick={() => pickPreset(p)}
                className="rounded-full bg-muted px-3.5 py-2 text-left text-[13.5px] font-bold text-foreground transition-colors hover:bg-accent-soft hover:text-accent-ink disabled:opacity-50"
              >
                <span className="mr-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{s.kinds[p.kind]}</span>
                {fill(s.presets[p.id] ?? p.id, p.values)}
              </button>
            ))}
          </div>
        </Card>
      )}

      <Card id="editor" className="scroll-mt-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-extrabold tracking-[-0.02em]">{s.editorTitle}</h2>
          <Segmented
            label={s.kindLabel}
            value={kind}
            onChange={setKind}
            options={[
              { value: "staffing", label: s.kinds.staffing },
              { value: "hours", label: s.kinds.hours },
              { value: "price", label: s.kinds.price },
              { value: "owner", label: s.kinds.owner },
            ]}
          />
        </div>
        <div className="grid gap-3">
          {changes.map((c, i) => (
            <ChangeEditor
              key={i}
              t={t}
              index={i}
              change={c}
              today={today}
              canRemove={changes.length > 1}
              onChange={(patch) => update(i, patch)}
              onRemove={() => setChanges(changes.filter((_, j) => j !== i))}
              problems={problems.filter((p) => p.index === i).map((p) => s.problems[p.problem])}
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {kind === "price" ? (
            <p className="max-w-md text-[12.5px] text-muted-foreground">{s.price.onePerRun}</p>
          ) : (
            <Button variant="ghost" type="button" onClick={() => setChanges([...changes, blankChange(kind, today)])} disabled={changes.length >= 6}>
              <Plus className="h-4 w-4" aria-hidden /> {s.addChange}
            </Button>
          )}
          <Button type="button" disabled={pending || problems.length > 0} onClick={() => run(draft, label)}>
            <Play className="h-4 w-4" aria-hidden /> {pending ? s.running : s.run}
          </Button>
        </div>
      </Card>

      <div id="result" className="scroll-mt-4">
        {result ? (
          result.res.ok ? (
            <div className="grid gap-4">
              <Results t={t} lang={lang} currency={currency} name={result.name} res={result.res} sample={sample} />
              {!sample && <RecordDecision key={`${result.name}-${JSON.stringify(result.draft)}`} t={t} lang={lang} draft={result.draft} name={result.name} todayDate={todayDate} />}
            </div>
          ) : (
            <Card className="text-[var(--src-default)]">{s.errors[result.res.error]}</Card>
          )
        ) : (
          <Card className="text-center text-muted-foreground">{pending ? s.running : s.emptyResult}</Card>
        )}
      </div>
      <p className="px-1 text-[13px] text-muted-foreground">
        <SourceBadge source="simulated" t={t} className="mr-2" />
        {s.notPrediction}
      </p>
    </div>
  );
}

/** "What change are you thinking of?": a sentence in, a filled form out. Free: no AI, runs in the browser. */
function ChangeBox({ t, today, aiOn, onFill }: { t: Dict; today: DayToday[]; aiOn: boolean; onFill: (d: ScenarioDraft, text: string) => void }) {
  const u = t.simulate.understand;
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: true; what: string; assumed: Assumption[] } | { ok: false; why: string } | null>(null);
  const submit = () => {
    const r = understandChange(text, today);
    if (!r.ok) return setMsg({ ok: false, why: r.why });
    setMsg({ ok: true, what: r.draft.changes.map((c) => describeChange(t, c)).join("; "), assumed: r.assumed });
    onFill(r.draft, text);
  };
  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 text-[15px] font-extrabold">
        <Wand2 className="h-4 w-4 text-accent-ink" aria-hidden /> {u.title}
      </h2>
      <p className="mb-3 text-[13px] text-muted-foreground">{u.help}</p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <InputBeam className="min-w-0 flex-1">
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={u.placeholder} aria-label={u.title} className="h-12" />
        </InputBeam>
        <Button type="submit" variant="ghost" disabled={!text.trim()}>
          {u.button}
        </Button>
      </form>
      {msg && (
        <div role="status" className={cn("mt-3 rounded-[12px] px-4 py-3 text-[13.5px]", msg.ok ? "bg-[var(--src-verified-bg)]" : "bg-[var(--src-default-bg)]")}>
          {msg.ok ? (
            <>
              <p className="font-bold text-[var(--src-verified)]">{fill(u.filled, { what: msg.what })}</p>
              {msg.assumed.length > 0 && (
                <>
                  <p className="mt-2 font-semibold">{u.assumedTitle}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {msg.assumed.map((a) => (
                      <li key={a}>{u.assumed[a]}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <>
              <p className="font-semibold text-[var(--src-default)]">{u.why[msg.why]}</p>
              {aiOn && (
                <Link href={`/chronos?q=${encodeURIComponent(text.slice(0, 300))}`} className="mt-2 inline-block font-bold text-accent-ink underline underline-offset-[3px]">
                  {u.askChronos}
                </Link>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function TodayStrip({ t, today }: { t: Dict; today: DayToday[] }) {
  const s = t.simulate;
  return (
    <div className="mt-6">
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.today}</p>
      <ul className="grid grid-cols-4 gap-1.5 text-center sm:grid-cols-7">
        {today.map((d) => (
          <li key={d.day} className={cn("rounded-[10px] px-1 py-2", d.closed ? "bg-white/5 text-[var(--hero-muted)]/60" : "bg-white/10")}>
            <div className="text-[12px] font-extrabold">{s.dayNames[d.day]}</div>
            {d.closed ? (
              <div className="mt-1 text-[11.5px]">{s.todayClosed}</div>
            ) : (
              <>
                <div className="mt-1 whitespace-nowrap text-[11.5px] font-semibold tabular-nums">
                  {d.open}–{d.close}
                </div>
                <div className="text-[11px] text-[var(--hero-muted)]">{fill(s.todayStaff, { n: d.staff })}</div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HourSelect({ value, onChange, from, to, label, id }: { value: number; onChange: (n: number) => void; from: number; to: number; label: string; id: string }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: to - from + 1 }, (_, k) => from + k).map((h) => (
          <option key={h} value={h}>
            {hh(h)}
          </option>
        ))}
      </Select>
    </div>
  );
}

function ChangeEditor({
  t,
  index,
  change,
  today,
  canRemove,
  onChange,
  onRemove,
  problems,
}: {
  t: Dict;
  index: number;
  change: ChangeDraft;
  today: DayToday[];
  canRemove: boolean;
  onChange: (patch: Partial<ChangeDraft>) => void;
  onRemove: () => void;
  problems: string[];
}) {
  const s = t.simulate;
  const id = (k: string) => `c${index}-${k}`;
  const days: Weekday[] = "days" in change ? change.days : [];
  const toggleDay = (d: Weekday) =>
    onChange({ days: days.includes(d) ? days.filter((x) => x !== d) : WEEKDAYS.filter((x) => x === d || days.includes(x)) } as Partial<ChangeDraft>);
  const same = (a: Weekday[]) => a.length === days.length && a.every((d) => days.includes(d));

  return (
    <fieldset className="rounded-[14px] bg-muted/60 p-4 shadow-[inset_0_0_0_1px_var(--border)]">
      <div className="mb-3 flex items-center justify-between">
        <legend className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{fill(s.change, { n: index + 1 })}</legend>
        {canRemove && (
          <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-[13px] font-bold text-muted-foreground hover:text-foreground">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {s.remove}
          </button>
        )}
      </div>

      {change.kind === "set_price" ? (
        <PriceEditor t={t} change={change} id={id} onChange={onChange} />
      ) : (
      <>
      <div className="mb-3">
        <span className="mb-1.5 block text-[13px] font-bold text-muted-foreground">{s.days}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {WEEKDAYS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={change.days.includes(d)}
              onClick={() => toggleDay(d)}
              className={cn(
                "h-9 min-w-11 rounded-[10px] px-2 text-[13px] font-bold transition-colors",
                change.days.includes(d) ? "bg-accent text-on-accent" : "bg-card text-muted-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] hover:text-foreground",
              )}
            >
              {s.dayNames[d]}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-border-strong" aria-hidden />
          {(
            [
              ["weekdays", WEEKDAYS_MON_FRI],
              ["weekend", WEEKEND],
              ["all", [...WEEKDAYS]],
            ] as const
          ).map(([k, days]) => (
            <button
              key={k}
              type="button"
              onClick={() => onChange({ days: [...days] })}
              className={cn("h-9 rounded-[10px] px-2.5 text-[12.5px] font-bold", same([...days]) ? "text-accent-ink underline underline-offset-4" : "text-muted-foreground hover:text-foreground")}
            >
              {s.quickDays[k]}
            </button>
          ))}
        </div>
      </div>

      {change.kind === "owner_off" ? (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <HourSelect id={id("from")} label={s.owner.from} value={change.fromHour} from={0} to={23} onChange={(n) => onChange({ fromHour: n })} />
            <HourSelect id={id("to")} label={s.to} value={change.toHour} from={1} to={24} onChange={(n) => onChange({ toHour: n })} />
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-bold text-muted-foreground">{s.owner.cover}</span>
            <Segmented
              label={s.owner.cover}
              value={change.cover}
              onChange={(v) => onChange({ cover: v } as Partial<ChangeDraft>)}
              options={[
                { value: "hire", label: s.owner.coverHire },
                { value: "none", label: s.owner.coverNone },
              ]}
            />
          </div>
          <p className="text-[12.5px] text-muted-foreground">{s.owner.help}</p>
        </div>
      ) : change.kind === "set_staff" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <HourSelect id={id("from")} label={s.from} value={change.fromHour} from={0} to={23} onChange={(n) => onChange({ fromHour: n })} />
          <HourSelect id={id("to")} label={s.to} value={change.toHour} from={1} to={24} onChange={(n) => onChange({ toHour: n })} />
          <div className="col-span-2 sm:col-span-1">
            <Label htmlFor={id("staff")}>{s.staffCount}</Label>
            <div className="flex items-center gap-2">
              <button type="button" className={STEP_BTN} aria-label="−1" onClick={() => onChange({ staff: Math.max(0, change.staff - 1) })}>
                <Minus className="h-4 w-4" aria-hidden />
              </button>
              <Input
                id={id("staff")}
                inputMode="numeric"
                className="w-16 text-center tabular-nums"
                value={change.staff}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if (Number.isFinite(n)) onChange({ staff: Math.min(30, Math.max(0, n)) });
                }}
              />
              <button type="button" className={STEP_BTN} aria-label="+1" onClick={() => onChange({ staff: Math.min(30, change.staff + 1) })}>
                <Plus className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <div>
            <span className="mb-1.5 block text-[13px] font-bold text-muted-foreground">{s.openOrClosed}</span>
            <Segmented
              label={s.openOrClosed}
              value={change.closed ? "closed" : "open"}
              onChange={(v) => onChange({ closed: v === "closed" })}
              options={[
                { value: "open", label: s.open },
                { value: "closed", label: s.closed },
              ]}
            />
          </div>
          {!change.closed && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <HourSelect id={id("open")} label={s.opens} value={change.open} from={0} to={23} onChange={(n) => onChange({ open: n })} />
              <HourSelect id={id("close")} label={s.closes} value={change.close} from={1} to={24} onChange={(n) => onChange({ close: n })} />
            </div>
          )}
          {opensNewHours(change, today) && <OwnGuess t={t} change={change} id={id} onChange={onChange} />}
        </div>
      )}
      </>
      )}
      {problems.length > 0 && (
        <ul className="mt-3 text-[13px] font-semibold text-[var(--src-default)]">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function OwnGuess({ t, change, id, onChange }: { t: Dict; change: HoursChangeDraft; id: (k: string) => string; onChange: (patch: Partial<ChangeDraft>) => void }) {
  const s = t.simulate;
  const [low, setLow] = useState(change.newHourCovers ? String(change.newHourCovers.low) : "");
  const [high, setHigh] = useState(change.newHourCovers ? String(change.newHourCovers.high) : "");
  const commit = (l: string, h: string) => {
    const a = Number(l.replace(",", "."));
    const b = Number(h.replace(",", "."));
    const ok = l.trim() !== "" && h.trim() !== "" && Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0;
    onChange({ newHourCovers: ok ? { low: a, high: b } : null } as Partial<HoursChangeDraft>);
  };
  return (
    <div className="rounded-[12px] bg-card p-3 shadow-[inset_0_0_0_1px_var(--border)]">
      <p className="text-[13.5px] font-bold">{s.ownGuess}</p>
      <p className="mb-2 text-[12.5px] text-muted-foreground">{s.ownGuessHelp}</p>
      <div className="grid max-w-xs grid-cols-2 gap-3">
        <div>
          <Label htmlFor={id("low")}>{s.ownGuessLow}</Label>
          <Input id={id("low")} inputMode="decimal" value={low} onChange={(e) => (setLow(e.target.value), commit(e.target.value, high))} />
        </div>
        <div>
          <Label htmlFor={id("high")}>{s.ownGuessHigh}</Label>
          <Input id={id("high")} inputMode="decimal" value={high} onChange={(e) => (setHigh(e.target.value), commit(low, e.target.value))} />
        </div>
      </div>
    </div>
  );
}

const PRICE_STEPS = [-10, -5, 3, 5, 10, 15];

function PriceEditor({ t, change, id, onChange }: { t: Dict; change: PriceChangeDraft; id: (k: string) => string; onChange: (patch: Partial<ChangeDraft>) => void }) {
  const s = t.simulate;
  const p = s.price;
  const [pct, setPct] = useState(String(change.percent));
  const [share, setShare] = useState(String(change.sharePercent));
  const num = (v: string) => {
    const n = Number(v.replace(",", ".").replace("−", "-"));
    return v.trim() !== "" && Number.isFinite(n) ? n : NaN;
  };
  // A preset can replace the change from outside: show its value unless the box holds what is being typed.
  const shown = (text: string, v: number) => (Number.isFinite(v) && num(text) !== v ? String(v) : text);
  const setPercent = (n: number) => (setPct(String(n)), onChange({ percent: n } as Partial<PriceChangeDraft>));
  return (
    <div className="grid gap-4">
      <div>
        <Label htmlFor={id("pct")}>{p.changeBy}</Label>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <div className="flex items-center gap-2">
          <button type="button" className={STEP_BTN} aria-label="−1%" onClick={() => setPercent(Math.max(PRICE_PERCENT.min, (Number.isFinite(change.percent) ? change.percent : 0) - 1))}>
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <div className="w-20 shrink-0">
          <Input
            id={id("pct")}
            inputMode="decimal"
            className="text-center tabular-nums"
            value={shown(pct, change.percent)}
            onChange={(e) => (setPct(e.target.value), onChange({ percent: num(e.target.value) } as Partial<PriceChangeDraft>))}
          />
          </div>
          <span className="text-[14px] font-bold text-muted-foreground">%</span>
          <button type="button" className={STEP_BTN} aria-label="+1%" onClick={() => setPercent(Math.min(PRICE_PERCENT.max, (Number.isFinite(change.percent) ? change.percent : 0) + 1))}>
            <Plus className="h-4 w-4" aria-hidden />
          </button>
          </div>
          <span className="mx-1 hidden h-5 w-px bg-border-strong sm:block" aria-hidden />
          <div className="flex flex-wrap items-center">
          {PRICE_STEPS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPercent(n)}
              className={cn("h-9 rounded-[10px] px-2.5 text-[12.5px] font-bold tabular-nums", change.percent === n ? "text-accent-ink underline underline-offset-4" : "text-muted-foreground hover:text-foreground")}
            >
              {n > 0 ? `+${n}` : `−${Math.abs(n)}`}%
            </button>
          ))}
          </div>
        </div>
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">{p.changeHelp}</p>
      </div>
      <div>
        <span className="mb-1.5 block text-[13px] font-bold text-muted-foreground">{p.onWhat}</span>
        <Segmented
          label={p.onWhat}
          value={change.scope}
          onChange={(v) => onChange({ scope: v } as Partial<PriceChangeDraft>)}
          options={[
            { value: "all", label: p.scopeAll },
            { value: "part", label: p.scopePart },
          ]}
        />
      </div>
      {change.scope === "part" && (
        <div className="rounded-[12px] bg-card p-3 shadow-[inset_0_0_0_1px_var(--border)]">
          <Label htmlFor={id("share")}>{p.shareLabel}</Label>
          <div className="flex items-center gap-2">
            <div className="w-20 shrink-0">
            <Input
              id={id("share")}
              inputMode="decimal"
              className="text-center tabular-nums"
              value={shown(share, change.sharePercent)}
              onChange={(e) => (setShare(e.target.value), onChange({ sharePercent: num(e.target.value) } as Partial<PriceChangeDraft>))}
            />
            </div>
            <span className="text-[14px] font-bold text-muted-foreground">{p.shareUnit}</span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-muted-foreground">{p.shareHelp}</p>
        </div>
      )}
    </div>
  );
}
