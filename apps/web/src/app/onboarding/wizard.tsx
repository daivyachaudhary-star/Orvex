"use client";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { fill, type Dict, type Lang } from "@/i18n";
import { INDUSTRIES } from "@/lib/onboarding/industries";
import {
  DAY_TYPES,
  GOAL_KINDS,
  REGIONS,
  REGION_DEFAULTS,
  buildCafeFacts,
  revenueCrossCheck,
  type CafeAnswers,
  type DayHours,
  type DayType,
  type GoalKind,
  type Region,
} from "@/lib/onboarding/cafe";
import { makeFormatter } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { SourceBadge } from "@/components/ui/source-badge";
import { cn } from "@/lib/cn";
import { NamePill } from "./name-pill";
import { MenuEditor, parsePrice, type MenuDraftItem } from "@/components/menu-editor";
import { submitCafeOnboarding, submitWaitlist } from "./actions";
import { findBusiness } from "./lookup-actions";
import { FoundStep, formatWeekHours, type FoundPicks, type LookupState } from "./found-step";
import type { WeekHours } from "@/lib/lookup/opening-hours";
import { foundSourceOf } from "@/lib/lookup/basis";
import type { Found, LookupResponse } from "@/lib/lookup/types";

/** Steps after the industry choice. Order = order asked. */
const STEPS = ["name", "found", "hours", "customers", "spend", "revenue", "staff", "wage", "fixed", "cushion", "food", "menu", "goals", "review"] as const;
type Step = (typeof STEPS)[number];
/** Steps the owner may answer with "I don't know". */
const SKIPPABLE = new Set<Step>(["hours", "customers", "spend", "revenue", "staff", "wage", "fixed", "food"]);

type NumKey = "customersWeekday" | "customersWeekend" | "spend" | "revenue" | "staffWeekday" | "staffWeekend" | "wage" | "fixed" | "food" | "rent" | "cash";
const STEP_FIELDS: Partial<Record<Step, NumKey[]>> = {
  customers: ["customersWeekday", "customersWeekend"],
  spend: ["spend"],
  revenue: ["revenue"],
  staff: ["staffWeekday", "staffWeekend"],
  wage: ["wage"],
  fixed: ["fixed"],
  food: ["food"],
};
/** Fact key → the step that asks it, for "Change" links on the review. */
const FACT_STEP: Record<string, Step> = {
  opening_hours: "hours",
  customers_per_day: "customers",
  avg_spend_gross: "spend",
  revenue_monthly_gross: "revenue",
  staff_on_shift: "staff",
  staff_hourly_cost: "wage",
  fixed_costs_monthly: "fixed",
  rent_monthly: "cushion",
  cash_reserves: "cushion",
  food_cost_share: "food",
};

type HoursDraft = Record<DayType, { open: boolean; from: number; to: number }>;

const parseNum = (s: string): number | null => {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};

function hoursFromDefaults(region: Region): HoursDraft {
  return draftFromWeek(REGION_DEFAULTS[region].openingHours);
}

function draftFromWeek(d: WeekHours): HoursDraft {
  const one = (h: DayHours) => (h === "closed" ? { open: false, from: 9, to: 17 } : { open: true, from: h.open, to: h.close });
  return { weekday: one(d.weekday), saturday: one(d.saturday), sunday: one(d.sunday) };
}

export function OnboardingWizard({ t, lang }: { t: Dict; lang: Lang }) {
  const o = t.onboarding;
  const [industry, setIndustry] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [name, setName] = useState("");
  const [nameDone, setNameDone] = useState(false);
  const [region, setRegion] = useState<Region>("EE");
  const [city, setCity] = useState("");
  const [hours, setHours] = useState<HoursDraft>(() => hoursFromDefaults("EE"));
  const [nums, setNums] = useState<Record<NumKey, string>>({
    customersWeekday: "", customersWeekend: "", spend: "", revenue: "", staffWeekday: "", staffWeekend: "", wage: "", fixed: "", food: "", rent: "", cash: "",
  });
  const [skipped, setSkipped] = useState<Set<Step>>(new Set());
  const [goals, setGoals] = useState<GoalKind[]>([]);
  const [menu, setMenu] = useState<MenuDraftItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [waitlistDone, setWaitlistDone] = useState(false);
  const [lookup, setLookup] = useState<LookupState | null>(null);
  const [picks, setPicks] = useState<FoundPicks>({ register: null, places: [], hoursFrom: null });
  /** Hours copied from a found place, kept to label the saved fact (only if the owner leaves them unchanged). */
  const [hoursFrom, setHoursFrom] = useState<Found["hoursFrom"]>(null);
  const [lookupOn] = useState(() => new Date().toISOString().slice(0, 10));

  const step = STEPS[stepIdx]!;
  const defaults = REGION_DEFAULTS[region];
  const fmt = useMemo(() => makeFormatter(t, lang, defaults.currency), [t, lang, defaults.currency]);

  /** Only what the owner ticked on "Is this you?". Nothing found is sent unless picked. */
  const found: Found | null = useMemo(() => {
    if (lookup?.phase !== "done" || !lookup.response.ok) return null;
    const r = lookup.response.result;
    const reg = r.register.matches.find((m) => m.regCode === picks.register) ?? null;
    const places = picks.places.map((ref) => r.places.matches.find((m) => m.ref === ref)).filter((p) => p !== undefined);
    if (!reg && places.length === 0) return null;
    return {
      on: lookupOn,
      register: reg && { regCode: reg.regCode, legalName: reg.legalName, legalAddress: reg.legalAddress },
      places: places.map((p) => ({ provider: p.provider, ref: p.ref, name: p.name, address: p.address, city: p.city, lat: p.lat, lon: p.lon })),
      hoursFrom: hoursFrom && picks.places.includes(hoursFrom.ref) ? hoursFrom : null,
    };
  }, [lookup, picks, hoursFrom, lookupOn]);

  const lookupKey = `${name.trim().toLowerCase()}|${city.trim().toLowerCase()}|${region}`;
  const runLookup = useCallback(() => {
    const key = lookupKey;
    setLookup({ key, phase: "loading" });
    setPicks({ register: null, places: [], hoursFrom: null });
    setHoursFrom(null);
    findBusiness({ name: name.trim(), town: city.trim(), region, lang })
      .catch((): LookupResponse => ({ ok: false, error: "disabled" }))
      .then((response) => setLookup((cur) => (cur?.key === key ? { key, phase: "done", response } : cur)));
  }, [lookupKey, name, city, region, lang]);
  // Search once when the owner reaches "Is this you?", and again only if the name, town or country changed.
  useEffect(() => {
    if (industry === "cafe_restaurant" && STEPS[stepIdx] === "found" && lookup?.key !== lookupKey) runLookup();
  }, [industry, stepIdx, lookup?.key, lookupKey, runLookup]);

  const answers: CafeAnswers = useMemo(() => {
    const n = (k: NumKey) => parseNum(nums[k]);
    const pair = (s: Step, a: NumKey, b: NumKey) =>
      skipped.has(s) || n(a) === null || n(b) === null ? null : { weekday: n(a)!, weekend: n(b)! };
    const one = (s: Step, k: NumKey) => (skipped.has(s) ? null : n(k));
    const dh = (d: DayType): DayHours => (hours[d].open ? { open: hours[d].from, close: hours[d].to } : "closed");
    return {
      businessName: name.trim(),
      region,
      city: city.trim(),
      openingHours: skipped.has("hours") ? null : { weekday: dh("weekday"), saturday: dh("saturday"), sunday: dh("sunday") },
      customersPerDay: pair("customers", "customersWeekday", "customersWeekend"),
      avgSpendGross: one("spend", "spend"),
      revenueMonthlyGross: one("revenue", "revenue"),
      staffOnShift: (() => {
        const p = pair("staff", "staffWeekday", "staffWeekend");
        return p && { weekday: Math.max(1, Math.round(p.weekday)), weekend: Math.max(1, Math.round(p.weekend)) };
      })(),
      staffHourlyCost: one("wage", "wage"),
      fixedCostsMonthly: one("fixed", "fixed"),
      foodCostPercent: one("food", "food"),
      // Optional and never defaulted: a blank box stays missing.
      rentMonthly: parseNum(nums.rent),
      cashReserves: parseNum(nums.cash),
      goals,
      menu: menu.map((m) => {
        const p = parsePrice(m.price);
        return { name: m.name.trim(), unitPrice: typeof p === "number" ? p : null, madeAhead: m.madeAhead, category: m.category };
      }),
      ...(found ? { found } : {}),
    };
  }, [name, region, city, hours, nums, skipped, goals, menu, found]);

  // ------------------------------------------------------------------ navigation

  function validate(s: Step): string | null {
    if (s === "name") return !name.trim() ? o.name.nameRequired : !city.trim() ? o.name.cityRequired : null;
    if (s === "menu") return menu.some((m) => !m.name.trim() || parsePrice(m.price) === "bad") ? t.menu.invalid : null;
    if (s === "hours" && !skipped.has("hours")) {
      if (DAY_TYPES.some((d) => hours[d].open && hours[d].to <= hours[d].from)) return o.hours.invalid;
      if (DAY_TYPES.every((d) => !hours[d].open)) return o.hours.invalid;
    }
    const fields = STEP_FIELDS[s];
    if (fields && !skipped.has(s) && fields.some((k) => parseNum(nums[k]) === null || (k !== "food" && parseNum(nums[k]) === 0)))
      return o.numberInvalid;
    if (s === "cushion") {
      for (const k of ["rent", "cash"] as const) if (nums[k].trim() && parseNum(nums[k]) === null) return o.numberInvalid;
      const rent = parseNum(nums.rent);
      const fixed = skipped.has("fixed") ? null : parseNum(nums.fixed);
      if (rent !== null && fixed !== null && rent > fixed) return t.risks.cushion.rentOverFixed;
    }
    if (s === "food" && !skipped.has(s)) {
      const v = parseNum(nums.food);
      if (v === null || v < 1 || v > 90) return o.numberInvalid;
    }
    return null;
  }

  const go = (i: number) => {
    setError(null);
    setStepIdx(Math.max(0, Math.min(STEPS.length - 1, i)));
  };
  const next = () => {
    const e = validate(step);
    if (e) return setError(e);
    if (step === "found") applyFoundHours();
    go(stepIdx + 1);
  };
  /** Copy the picked place's hours into the hours step. The owner checks them there. */
  function applyFoundHours() {
    if (lookup?.phase !== "done" || !lookup.response.ok || !picks.hoursFrom) return setHoursFrom(null);
    const p = lookup.response.result.places.matches.find((m) => m.ref === picks.hoursFrom);
    if (!p?.hours) return setHoursFrom(null);
    if (hoursFrom?.ref === p.ref) return; // already applied; keep any changes the owner made since
    setHours(draftFromWeek(p.hours));
    unskip("hours");
    setHoursFrom({ provider: p.provider, ref: p.ref, raw: p.openingHoursRaw, hours: p.hours });
  }
  const skipFound = () => {
    setPicks({ register: null, places: [], hoursFrom: null });
    setHoursFrom(null);
    go(stepIdx + 1);
  };
  const skip = () => {
    setSkipped((s) => new Set(s).add(step));
    go(stepIdx + 1);
  };
  const unskip = (s: Step) => setSkipped((prev) => { const n = new Set(prev); n.delete(s); return n; });
  const setNum = (k: NumKey, v: string) => { setNums((p) => ({ ...p, [k]: v })); unskip(step); };

  const submit = () =>
    start(async () => {
      setError(null);
      const res = await submitCafeOnboarding(answers);
      if (res && !res.ok) setError(o.error);
    });

  // ------------------------------------------------------------------ industry choice

  if (industry === null || industry !== "cafe_restaurant") {
    const chosen = INDUSTRIES.find((i) => i.id === industry);
    const label = (id: string) => o.industry.industries[id]?.label ?? id;
    if (chosen && !chosen.available) {
      return (
        <Card className="fade-up mx-auto max-w-xl">
          <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-[12px] font-bold text-muted-foreground">{o.industry.comingSoonTag}</span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-[-0.03em]">{fill(o.industry.comingSoonTitle, { industry: label(chosen.id) })}</h1>
          <p className="mt-2 text-muted-foreground">{o.industry.comingSoonBody}</p>
          {waitlistDone ? (
            <p className="mt-5 flex items-center gap-2 font-semibold text-accent-ink"><Check className="h-4 w-4" aria-hidden />{fill(o.industry.notified, { industry: label(chosen.id) })}</p>
          ) : (
            <form
              className="mt-5 grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return setError(o.name.nameRequired);
                start(async () => {
                  const r = await submitWaitlist(chosen.id, name);
                  if (r.ok) setWaitlistDone(true);
                  else setError(o.error);
                });
              }}
            >
              <div>
                <Label htmlFor="wl-name">{o.name.name}</Label>
                <Input id="wl-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
              </div>
              {error && <p className="text-[13.5px] font-semibold text-[var(--src-default)]">{error}</p>}
              <Button type="submit" disabled={pending}>{o.industry.notify}</Button>
            </form>
          )}
          <Button variant="link" className="mt-4" onClick={() => { setIndustry(null); setError(null); setWaitlistDone(false); }}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {o.industry.pickAnother}
          </Button>
        </Card>
      );
    }
    return (
      <div className="fade-up">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">{o.industry.title}</h1>
        <p className="mb-5 mt-1 text-muted-foreground">{o.industry.subtitle}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {INDUSTRIES.map((ind) => (
            <button
              key={ind.id}
              type="button"
              onClick={() => setIndustry(ind.id)}
              className={cn(
                "glass group flex items-start justify-between gap-3 rounded-card p-5 text-left transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--ring)]",
                ind.available ? "shadow-[inset_0_0_0_1.5px_var(--accent-ink)]" : "shadow-[inset_0_0_0_1px_var(--border),var(--shadow-card)]",
              )}
            >
              <span>
                <span className="block text-[16px] font-extrabold tracking-[-0.01em]">{o.industry.industries[ind.id]?.label}</span>
                <span className="mt-0.5 block text-[13.5px] text-muted-foreground">{o.industry.industries[ind.id]?.hint}</span>
              </span>
              {ind.available ? (
                <ArrowRight className="mt-1 h-4 w-4 flex-none text-accent-ink transition-transform group-hover:translate-x-0.5" aria-hidden />
              ) : (
                <span className="flex-none rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-bold text-muted-foreground">{o.industry.comingSoonTag}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ café steps

  const numberField = (k: NumKey, label: string, suffix: string, placeholder: string) => (
    <div>
      <Label htmlFor={k}>{label}</Label>
      <div className="relative">
        <Input id={k} inputMode="decimal" value={nums[k]} onChange={(e) => setNum(k, e.target.value)} placeholder={placeholder} className="pr-24" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] font-semibold text-muted-foreground">{suffix}</span>
      </div>
    </div>
  );
  const mode = (v: number | { mode: number }) => String(typeof v === "number" ? v : v.mode);
  const cur = defaults.currency === "EUR" ? "€" : defaults.currency;

  const header = (title: string, help?: string) => (
    <>
      <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">{title}</h1>
      {help && <p className="mt-1.5 text-muted-foreground">{help}</p>}
    </>
  );

  let body: React.ReactNode;
  switch (step) {
    case "name":
      body = (
        <>
          {header(o.name.title)}
          <div className="mt-6 grid gap-5">
            <NamePill
              value={name}
              onChange={setName}
              onDone={() => {
                if (!name.trim()) return;
                setNameDone(true);
                requestAnimationFrame(() => document.getElementById("city")?.focus());
              }}
              label={o.name.name}
              cta={o.name.cta}
              placeholder={o.name.namePlaceholder}
              next={t.common.next}
            />
            {(nameDone || Boolean(error)) && (
            <div className="fade-up grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="region">{o.name.region}</Label>
                <Select id="region" value={region} onChange={(e) => { const r = e.target.value as Region; setRegion(r); if (skipped.has("hours")) setHours(hoursFromDefaults(r)); }}>
                  {REGIONS.map((r) => <option key={r} value={r}>{o.name.regions[r]}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="city">{o.name.city}</Label>
                <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} required aria-required="true" />
              </div>
            </div>
            )}
          </div>
        </>
      );
      break;
    case "found":
      body = <FoundStep t={t} name={name.trim()} town={city.trim()} state={lookup} picks={picks} onPicks={setPicks} onRetry={runLookup} />;
      break;
    case "hours":
      body = (
        <>
          {header(o.hours.title, o.hours.help)}
          {hoursFrom && JSON.stringify(answers.openingHours) === JSON.stringify(hoursFrom.hours) && (
            <p className="mt-3 rounded-[12px] bg-muted px-3 py-2.5 text-[13px] font-semibold text-muted-foreground">
              {fill(t.lookup.hoursPrefilled, { source: t.lookup.sourceName[hoursFrom.provider], raw: hoursFrom.raw ?? formatWeekHours(hoursFrom.hours, t) })}
            </p>
          )}
          <div className="mt-5 grid gap-3">
            {DAY_TYPES.map((d) => (
              <div key={d} className="grid items-center gap-3 rounded-[14px] bg-muted/60 p-3 sm:grid-cols-[150px_auto_1fr]">
                <span className="text-[14.5px] font-bold">{o.hours[d]}</span>
                <Segmented
                  label={o.hours[d]}
                  value={hours[d].open ? "open" : "closed"}
                  options={[{ value: "open", label: o.hours.open }, { value: "closed", label: o.hours.closed }]}
                  onChange={(v) => { setHours((h) => ({ ...h, [d]: { ...h[d], open: v === "open" } })); unskip("hours"); }}
                />
                {hours[d].open && (
                  <div className="flex items-center gap-2">
                    <Select aria-label={`${o.hours[d]}: ${o.hours.opens}`} value={hours[d].from} onChange={(e) => { setHours((h) => ({ ...h, [d]: { ...h[d], from: Number(e.target.value) } })); unskip("hours"); }} className="w-24">
                      {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{`${i}:00`}</option>)}
                    </Select>
                    <span className="text-muted-foreground">–</span>
                    <Select aria-label={`${o.hours[d]}: ${o.hours.closes}`} value={hours[d].to} onChange={(e) => { setHours((h) => ({ ...h, [d]: { ...h[d], to: Number(e.target.value) } })); unskip("hours"); }} className="w-24">
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{`${i}:00`}</option>)}
                    </Select>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      );
      break;
    case "customers":
      body = (
        <>
          {header(o.customers.title, o.customers.help)}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {numberField("customersWeekday", o.customers.weekday, "", mode(defaults.customersPerDay.weekday))}
            {numberField("customersWeekend", o.customers.weekend, "", mode(defaults.customersPerDay.weekend))}
          </div>
        </>
      );
      break;
    case "spend":
      body = <>{header(o.spend.title, o.spend.help)}<div className="mt-5 max-w-xs">{numberField("spend", o.spend.label, cur, mode(defaults.avgSpendGross))}</div></>;
      break;
    case "revenue":
      body = <>{header(o.revenue.title, o.revenue.help)}<div className="mt-5 max-w-xs">{numberField("revenue", o.revenue.label, `${cur} ${t.common.perMonth}`, "")}</div></>;
      break;
    case "staff":
      body = (
        <>
          {header(o.staff.title, o.staff.help)}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {numberField("staffWeekday", o.staff.weekday, "", String(defaults.staffOnShift.weekday))}
            {numberField("staffWeekend", o.staff.weekend, "", String(defaults.staffOnShift.weekend))}
          </div>
        </>
      );
      break;
    case "wage":
      body = <>{header(o.wage.title, o.wage.help)}<div className="mt-5 max-w-xs">{numberField("wage", o.wage.label, `${cur} ${t.common.perHour}`, String(defaults.staffHourlyCost))}</div></>;
      break;
    case "fixed":
      body = <>{header(o.fixed.title, o.fixed.help)}<div className="mt-5 max-w-xs">{numberField("fixed", o.fixed.label, `${cur} ${t.common.perMonth}`, String(defaults.fixedCostsMonthly))}</div></>;
      break;
    case "cushion":
      body = (
        <>
          {header(t.risks.cushion.title, t.risks.cushion.help)}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {numberField("rent", t.risks.cushion.rent, `${cur} ${t.common.perMonth}`, "")}
            {numberField("cash", t.risks.cushion.cash, cur, "")}
          </div>
          <p className="mt-3 text-[13px] text-muted-foreground">{t.risks.cushion.blank}</p>
        </>
      );
      break;
    case "food":
      body = <>{header(o.food.title, o.food.help)}<div className="mt-5 max-w-xs">{numberField("food", o.food.label, "%", String(Math.round(defaults.foodCostShare.mode * 100)))}</div></>;
      break;
    case "menu":
      body = (
        <>
          {header(t.menu.onboardingTitle, t.menu.onboardingHelp)}
          <div className="mt-5">
            <MenuEditor t={t} items={menu} onChange={setMenu} currencySymbol={cur} />
          </div>
        </>
      );
      break;
    case "goals":
      body = (
        <>
          {header(o.goals.title, o.goals.help)}
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {GOAL_KINDS.map((g) => {
              const on = goals.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGoals((gs) => (on ? gs.filter((x) => x !== g) : [...gs, g]))}
                  className={cn(
                    "flex h-12 items-center justify-between rounded-[12px] px-4 text-left text-[14.5px] font-bold transition-colors",
                    on ? "bg-accent-soft text-accent-ink shadow-[inset_0_0_0_1.5px_var(--accent-ink)]" : "bg-card shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-muted",
                  )}
                >
                  {o.goals.options[g]}
                  {on && <Check className="h-4 w-4" aria-hidden />}
                </button>
              );
            })}
          </div>
        </>
      );
      break;
    case "review": {
      const facts = buildCafeFacts(answers, "2000-01-01").filter((f) => f.key !== "demand_day_shape");
      const cc = revenueCrossCheck(answers);
      body = (
        <>
          {header(o.review.title, o.review.subtitle)}
          <p className="mt-3 rounded-[12px] bg-muted px-3 py-2.5 text-[13px] font-semibold text-muted-foreground">{t.common.disclaimer}</p>
          {cc && (
            <p className="mt-4 rounded-[12px] bg-[var(--src-default-bg)] p-3 text-[14px] font-semibold text-[var(--src-default)]">
              {fill(o.review.crossCheck, { implied: fmt.money(cc.implied), given: fmt.money(cc.given) })}
            </p>
          )}
          <ul className="mt-5 divide-y divide-border">
            <li className="flex items-center justify-between gap-3 py-3">
              <span className="font-bold">{answers.businessName}</span>
              <span className="text-[14px] text-muted-foreground">{[answers.city, o.name.regions[region]].filter(Boolean).join(", ")}</span>
            </li>
            {found?.register && (
              <li className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <div className="text-[13px] font-bold text-muted-foreground">{t.lookup.legalName}</div>
                  <div className="text-[15px] font-semibold">{found.register.legalName} · {fill(t.lookup.regCode, { code: found.register.regCode })}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-[12px] font-bold text-muted-foreground">{t.lookup.from.register}</span>
                  <Button variant="link" onClick={() => go(STEPS.indexOf("found"))}>{o.review.edit}</Button>
                </div>
              </li>
            )}
            {found && found.places.length > 0 && (
              <li className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <div className="text-[13px] font-bold text-muted-foreground">{t.lookup.locations}</div>
                  {found.places.map((p, i) => (
                    <div key={p.ref} className="text-[15px] font-semibold">
                      {p.name}{p.address ? `, ${p.address}` : ""}{i === 0 && found.places.length > 1 ? ` (${t.lookup.main})` : ""}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-[12px] font-bold text-muted-foreground">{t.lookup.from[found.places[0]!.provider]}</span>
                  <Button variant="link" onClick={() => go(STEPS.indexOf("found"))}>{o.review.edit}</Button>
                </div>
              </li>
            )}
            {facts.map((f) => (
              <li key={f.key} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <div className="text-[13px] font-bold text-muted-foreground">{t.profile.facts[f.key]}</div>
                  <div className="text-[15px] font-semibold">{fmt.formatFact(f)}</div>
                </div>
                <div className="flex items-center gap-3">
                  {f.source !== "default" && foundSourceOf(f.basis) && (
                    <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-[12px] font-bold text-muted-foreground">{t.lookup.from[foundSourceOf(f.basis)!.provider]}</span>
                  )}
                  <SourceBadge source={f.source} t={t} />
                  {FACT_STEP[f.key] && (
                    <Button variant="link" onClick={() => go(STEPS.indexOf(FACT_STEP[f.key]!))}>{o.review.edit}</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      );
      break;
    }
  }

  const progress = ((stepIdx + 1) / STEPS.length) * 100;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-[13px] font-bold text-muted-foreground">{fill(o.stepOf, { n: stepIdx + 1, total: STEPS.length })}</span>
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${progress}%`, background: "linear-gradient(90deg,var(--accent-bright),var(--accent))" }} />
        </div>
      </div>
      <Card key={step} className="fade-up">
        {body}
        {skipped.has(step) && step !== "review" && <p className="mt-4 text-[13.5px] font-semibold text-[var(--src-default)]">{o.skipped}</p>}
        {error && <p role="alert" className="mt-4 text-[13.5px] font-semibold text-[var(--src-default)]">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => (stepIdx === 0 ? setIndustry(null) : go(stepIdx - 1))}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> {t.common.back}
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            {SKIPPABLE.has(step) && <Button variant="link" onClick={skip}>{o.skip}</Button>}
            {step === "found" && found && <Button variant="link" onClick={skipFound}>{t.lookup.skip}</Button>}
            {step === "review" ? (
              <Button onClick={submit} disabled={pending}>{pending ? o.saving : o.finish}</Button>
            ) : (
              <Button onClick={next}>
                {step === "found" && found ? t.lookup.confirm : t.common.next} <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
