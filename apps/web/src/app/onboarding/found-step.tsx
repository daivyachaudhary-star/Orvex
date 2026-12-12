"use client";
import { Check, Loader2, MapPin, RotateCw } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import type { DayHours } from "@/lib/onboarding/cafe";
import type { LookupResponse, PlaceMatch } from "@/lib/lookup/types";
import type { WeekHours } from "@/lib/lookup/opening-hours";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type LookupState =
  | { key: string; phase: "loading" }
  | { key: string; phase: "done"; response: LookupResponse };

export interface FoundPicks {
  register: string | null;
  /** Place refs in the order ticked: the first is the main location. */
  places: string[];
  /** Ref of the place whose opening hours fill in the hours step. */
  hoursFrom: string | null;
}

export function formatWeekHours(h: WeekHours, t: Dict): string {
  const o = t.onboarding.hours;
  const one = (d: DayHours) => (d === "closed" ? o.closed.toLowerCase() : `${d.open}–${d.close}`);
  return `${o.weekday} ${one(h.weekday)} · ${o.saturday} ${one(h.saturday)} · ${o.sunday} ${one(h.sunday)}`;
}

const tag = "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold";
const foundTag = cn(tag, "bg-muted text-muted-foreground");

export function FoundStep({
  t, name, town, state, picks, onPicks, onRetry,
}: {
  t: Dict;
  name: string;
  town: string;
  state: LookupState | null;
  picks: FoundPicks;
  onPicks: (p: FoundPicks) => void;
  onRetry: () => void;
}) {
  const L = t.lookup;
  const header = (
    <>
      <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">{L.title}</h1>
      <p className="mt-1.5 text-muted-foreground">{fill(L.help, { name, town })}</p>
    </>
  );

  if (!state || state.phase === "loading") {
    return (
      <>
        {header}
        <p role="status" className="mt-6 flex items-center gap-2.5 font-semibold text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {fill(L.searching, { name, town })}
        </p>
      </>
    );
  }

  const res = state.response;
  if (!res.ok) {
    return (
      <>
        {header}
        <p role="alert" className="mt-5 rounded-[12px] bg-[var(--src-default-bg)] p-3 text-[14px] font-semibold text-[var(--src-default)]">
          {res.error === "rate_limited" ? L.rateLimited : L.unavailable}
        </p>
      </>
    );
  }

  const { register, places } = res.result;
  const togglePlace = (p: PlaceMatch) => {
    const on = picks.places.includes(p.ref);
    const next = on ? picks.places.filter((r) => r !== p.ref) : [...picks.places, p.ref];
    // Offer the first ticked place with readable hours, unless the owner chose another one.
    let hoursFrom = picks.hoursFrom && next.includes(picks.hoursFrom) ? picks.hoursFrom : null;
    if (!hoursFrom) hoursFrom = next.find((r) => places.matches.find((m) => m.ref === r)?.hours) ?? null;
    onPicks({ ...picks, places: next, hoursFrom });
  };
  const unavailable = register.status === "unavailable" || places.status === "unavailable";

  return (
    <>
      {header}

      {register.status !== "off" && (
        <section className="mt-6" aria-labelledby="reg-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="reg-title" className="text-[16px] font-extrabold">{L.registerTitle}</h2>
            <span className={foundTag}>{L.from.register}</span>
          </div>
          {register.status === "ok" ? (
            <>
              <p className="mb-2.5 mt-0.5 text-[13.5px] text-muted-foreground">{L.registerHelp}</p>
              <div role="radiogroup" aria-labelledby="reg-title" className="grid gap-2">
                {[...register.matches, null].map((m) => {
                  const value = m?.regCode ?? null;
                  const on = picks.register === value;
                  return (
                    <button
                      key={value ?? "none"}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => onPicks({ ...picks, register: value })}
                      className={cn(
                        "flex items-start gap-3 rounded-[12px] px-4 py-3 text-left transition-colors",
                        on ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent-ink)]" : "bg-card shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-muted",
                      )}
                    >
                      <span className={cn("mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border-2", on ? "border-accent-ink" : "border-[var(--border-strong)]")}>
                        {on && <span className="h-2 w-2 rounded-full bg-accent-ink" />}
                      </span>
                      {m ? (
                        <span className="min-w-0">
                          <span className="block text-[14.5px] font-bold">{m.legalName}</span>
                          <span className="block text-[13px] text-muted-foreground">
                            {fill(L.regCode, { code: m.regCode })}
                            {m.status !== "R" && <> · <span className="font-bold text-[var(--src-default)]">{L.status[m.status] ?? m.status}</span></>}
                          </span>
                          {m.legalAddress && <span className="block text-[13px] text-muted-foreground">{m.legalAddress}</span>}
                        </span>
                      ) : (
                        <span className="text-[14.5px] font-bold">{L.registerNone}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-1 text-[14px] text-muted-foreground">{register.status === "empty" ? L.registerEmpty : L.registerUnavailable}</p>
          )}
        </section>
      )}

      <section className="mt-6" aria-labelledby="places-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="places-title" className="text-[16px] font-extrabold">{L.placesTitle}</h2>
        </div>
        {places.status === "ok" ? (
          <>
            <p className="mb-2.5 mt-0.5 text-[13.5px] text-muted-foreground">{L.placesHelp}</p>
            <ul className="grid gap-2">
              {places.matches.map((p) => {
                const idx = picks.places.indexOf(p.ref);
                const on = idx >= 0;
                return (
                  <li key={p.ref}>
                    <div className={cn("rounded-[12px] transition-colors", on ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent-ink)]" : "bg-card shadow-[inset_0_0_0_1px_var(--border-strong)]")}>
                      <button type="button" role="checkbox" aria-checked={on} onClick={() => togglePlace(p)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                        <span className={cn("mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-[5px] border-2", on ? "border-accent-ink bg-accent-ink text-white" : "border-[var(--border-strong)]")}>
                          {on && <Check className="h-3 w-3" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[14.5px] font-bold">{p.name}</span>
                            {idx === 0 && <span className={cn(tag, "bg-accent-ink text-white")}>{L.main}</span>}
                            <span className={foundTag}>{L.from[p.provider]}</span>
                          </span>
                          {p.address && (
                            <span className="mt-0.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                              <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden /> {p.address}
                            </span>
                          )}
                          <span className="mt-0.5 block text-[13px] text-muted-foreground">
                            {p.hours ? fill(L.hoursOnMap, { hours: formatWeekHours(p.hours, t) }) : p.openingHoursRaw ? fill(L.hoursOnMap, { hours: p.openingHoursRaw }) : L.noHours}
                          </span>
                        </span>
                      </button>
                      {on && p.hours && (
                        <label className="flex cursor-pointer items-start gap-2.5 border-t border-border px-4 py-2.5 text-[13.5px] font-semibold">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-[var(--accent-ink)]"
                            checked={picks.hoursFrom === p.ref}
                            onChange={(e) => onPicks({ ...picks, hoursFrom: e.target.checked ? p.ref : null })}
                          />
                          <span>
                            {L.useHours}
                            {p.hoursApproximate && <span className="block font-normal text-muted-foreground">{L.hoursApprox}</span>}
                          </span>
                        </label>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-1 text-[14px] text-muted-foreground">{places.status === "empty" ? L.placesEmpty : L.placesUnavailable}</p>
        )}
      </section>

      {unavailable && (
        <Button variant="link" className="mt-3" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" aria-hidden /> {L.retry}
        </Button>
      )}

      <p className="mt-6 text-[11.5px] leading-relaxed text-muted-foreground">
        {register.status !== "off" && <>{L.attribution.register} · </>}
        {places.providers.map((p, i) => (
          <span key={p}>
            {i > 0 && " · "}
            {p === "osm" ? <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{L.attribution.osm}</a> : L.attribution[p]}
          </span>
        ))}
      </p>
    </>
  );
}
