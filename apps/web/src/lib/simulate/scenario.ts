/**
 * What-if scenarios for the café engine, in the shape the screens edit them.
 * Client-safe: no engine code, no server code. The server turns a draft into the engine's scenario.
 */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WEEKDAYS_MON_FRI: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
export const WEEKEND: Weekday[] = ["sat", "sun"];

export type ScenarioKind = "staffing" | "hours" | "price" | "owner";

export interface StaffChangeDraft {
  kind: "set_staff";
  days: Weekday[];
  fromHour: number;
  /** Exclusive: 14 means up to 14:00. */
  toHour: number;
  staff: number;
}

export interface HoursChangeDraft {
  kind: "set_hours";
  days: Weekday[];
  closed: boolean;
  open: number;
  close: number;
  /** Owner's own guess of customers in each newly opened hour (low and high). Optional. */
  newHourCovers?: { low: number; high: number } | null;
}

/**
 * The owner stops working in the café in these hours. "hire": a paid person takes their place.
 * "none": nobody does, so one fewer person is on shift. Assumes the owner is one of today's people on shift.
 */
export interface OwnerOffDraft {
  kind: "owner_off";
  days: Weekday[];
  fromHour: number;
  /** Exclusive: 18 means up to 18:00. */
  toHour: number;
  cover: "hire" | "none";
}

export interface PriceChangeDraft {
  kind: "set_price";
  /** Price change in percent, e.g. 10 for +10%. */
  percent: number;
  /** Whole menu, or part of it (e.g. coffee and drinks). */
  scope: "all" | "part";
  /** For "part": the share of today's sales those items make up, in percent. */
  sharePercent: number;
}

/** Price changes the screens accept, in percent. The engine accepts more, but beyond ±30% its studies say little. */
export const PRICE_PERCENT = { min: -30, max: 30 } as const;

export type ChangeDraft = StaffChangeDraft | HoursChangeDraft | PriceChangeDraft | OwnerOffDraft;

/** The kind of change each kind of run holds. A run holds one kind only. */
export const CHANGE_OF_KIND = { staffing: "set_staff", hours: "set_hours", price: "set_price", owner: "owner_off" } as const satisfies Record<ScenarioKind, ChangeDraft["kind"]>;

export interface ScenarioDraft {
  kind: ScenarioKind;
  changes: ChangeDraft[];
}

/** Today's week as the engine sees it, one entry per weekday. */
export type DayToday = { day: Weekday; closed: true } | { day: Weekday; closed: false; open: number; close: number; staff: number };

/** A ready-made change an owner can start from. Labels are translation keys. */
export interface Preset {
  id: string;
  kind: ScenarioKind;
  /** Placeholder values for the label, e.g. { from: 14 }. */
  values: Record<string, string | number>;
  changes: ChangeDraft[];
}

const openDays = (today: DayToday[], days: Weekday[]) =>
  today.filter((d): d is Extract<DayToday, { closed: false }> => !d.closed && days.includes(d.day));

/** Same value on every listed day, or null when the days differ. */
function common<T>(xs: T[]): T | null {
  return xs.length > 0 && xs.every((x) => x === xs[0]) ? xs[0]! : null;
}

/**
 * Starting points built from the café's own week. A preset is only offered when it makes sense
 * (no "one fewer person" when only one person works).
 */
export function presetsFor(today: DayToday[]): Preset[] {
  const out: Preset[] = [];
  const wk = openDays(today, WEEKDAYS_MON_FRI);
  const we = openDays(today, WEEKEND);
  const wkStaff = common(wk.map((d) => d.staff));
  const wkOpen = common(wk.map((d) => d.open));
  const wkClose = common(wk.map((d) => d.close));
  const days = (xs: Array<{ day: Weekday }>) => xs.map((d) => d.day);

  // Staffing
  if (wk.length && wkStaff !== null && wkStaff >= 2 && wkClose !== null && wkClose > 15) {
    const from = Math.max(14, (wkOpen ?? 0) + 1);
    out.push({ id: "staffAfternoonMinusOne", kind: "staffing", values: { from, n: wkStaff - 1 }, changes: [{ kind: "set_staff", days: days(wk), fromHour: from, toHour: wkClose, staff: wkStaff - 1 }] });
  }
  if (wk.length && wkStaff !== null && wkOpen !== null && wkClose !== null && wkOpen <= 12 && wkClose >= 14)
    out.push({ id: "staffLunchPlusOne", kind: "staffing", values: { n: wkStaff + 1 }, changes: [{ kind: "set_staff", days: days(wk), fromHour: 12, toHour: 14, staff: wkStaff + 1 }] });
  const weStaff = common(we.map((d) => d.staff));
  if (we.length && weStaff !== null && weStaff >= 2)
    out.push({
      id: "staffWeekendMinusOne",
      kind: "staffing",
      values: { n: weStaff - 1 },
      changes: we.map((d) => ({ kind: "set_staff" as const, days: [d.day], fromHour: d.open, toHour: d.close, staff: weStaff - 1 })),
    });

  // The owner's own time: a paid person takes over weekday afternoons.
  if (wk.length && wkStaff !== null && wkStaff >= 1 && wkClose !== null && wkClose > 15) {
    const from = Math.max(14, (wkOpen ?? 0) + 1);
    out.push({ id: "ownerAfternoonsHire", kind: "owner", values: { from }, changes: [{ kind: "owner_off", days: days(wk), fromHour: from, toHour: wkClose, cover: "hire" }] });
  }

  // Opening hours
  if (wk.length && wkOpen !== null && wkClose !== null && wkClose - wkOpen > 2) {
    out.push({ id: "hoursCloseEarlier", kind: "hours", values: { close: wkClose - 1 }, changes: [{ kind: "set_hours", days: days(wk), closed: false, open: wkOpen, close: wkClose - 1 }] });
    out.push({ id: "hoursOpenLater", kind: "hours", values: { open: wkOpen + 1 }, changes: [{ kind: "set_hours", days: days(wk), closed: false, open: wkOpen + 1, close: wkClose }] });
  }
  const sat = openDays(today, ["sat"])[0];
  if (sat && sat.close < 24)
    out.push({ id: "hoursSaturdayLonger", kind: "hours", values: { close: sat.close + 1 }, changes: [{ kind: "set_hours", days: ["sat"], closed: false, open: sat.open, close: sat.close + 1 }] });
  const sun = today.find((d) => d.day === "sun");
  if (sun && !sun.closed) out.push({ id: "hoursCloseSunday", kind: "hours", values: {}, changes: [{ kind: "set_hours", days: ["sun"], closed: true, open: sun.open, close: sun.close }] });
  else if (sun) out.push({ id: "hoursOpenSunday", kind: "hours", values: { open: 10, close: 16 }, changes: [{ kind: "set_hours", days: ["sun"], closed: false, open: 10, close: 16 }] });

  // Prices: always offered; they don't depend on the week's shape.
  const price = (id: string, percent: number, scope: "all" | "part" = "all", sharePercent = 50): Preset => ({
    id,
    kind: "price",
    values: { p: percent, share: sharePercent },
    changes: [{ kind: "set_price", percent, scope, sharePercent }],
  });
  out.push(price("priceAllPlus5", 5), price("priceAllPlus10", 10), price("priceDrinksPlus10", 10, "part", 50), price("priceAllMinus5", -5));
  return out;
}

/** An empty change to start editing from, based on today's hours. */
export function blankChange(kind: ScenarioKind, today: DayToday[]): ChangeDraft {
  const wk = openDays(today, WEEKDAYS_MON_FRI);
  const first = wk[0] ?? openDays(today, [...WEEKDAYS])[0];
  const days = wk.length ? wk.map((d) => d.day) : first ? [first.day] : (["mon"] as Weekday[]);
  const open = first?.open ?? 9;
  const close = first?.close ?? 17;
  if (kind === "price") return { kind: "set_price", percent: 5, scope: "all", sharePercent: 50 };
  if (kind === "staffing") return { kind: "set_staff", days, fromHour: open, toHour: close, staff: first?.staff ?? 1 };
  if (kind === "owner") return { kind: "owner_off", days, fromHour: Math.min(close - 1, Math.max(14, open + 1)), toHour: close, cover: "hire" };
  return { kind: "set_hours", days, closed: false, open, close };
}

/** Problems the owner can fix before running. Keys are translation keys. */
export type DraftProblem = "noDays" | "hoursOrder" | "coversOrder" | "priceZero" | "priceRange" | "shareRange" | "onePrice";

export function draftProblems(draft: ScenarioDraft): Array<{ index: number; problem: DraftProblem }> {
  const out: Array<{ index: number; problem: DraftProblem }> = [];
  draft.changes.forEach((c, index) => {
    if (c.kind === "set_price") {
      if (!Number.isFinite(c.percent) || c.percent === 0) out.push({ index, problem: "priceZero" });
      else if (c.percent < PRICE_PERCENT.min || c.percent > PRICE_PERCENT.max) out.push({ index, problem: "priceRange" });
      if (c.scope === "part" && (!Number.isFinite(c.sharePercent) || c.sharePercent < 1 || c.sharePercent > 100)) out.push({ index, problem: "shareRange" });
      if (draft.changes.filter((x) => x.kind === "set_price").length > 1) out.push({ index, problem: "onePrice" });
      return;
    }
    if (c.days.length === 0) out.push({ index, problem: "noDays" });
    if ((c.kind === "set_staff" || c.kind === "owner_off") && c.toHour <= c.fromHour) out.push({ index, problem: "hoursOrder" });
    if (c.kind === "set_hours" && !c.closed && c.close <= c.open) out.push({ index, problem: "hoursOrder" });
    if (c.kind === "set_hours" && c.newHourCovers && c.newHourCovers.high < c.newHourCovers.low) out.push({ index, problem: "coversOrder" });
  });
  return out;
}

/** The engine's scenario for a draft. Validated again by the engine's own schema on the server. */
export function draftToEngineScenario(draft: ScenarioDraft, name: string) {
  return {
    name,
    changes: draft.changes.map((c) => {
      if (c.kind === "set_staff") return { kind: c.kind, days: c.days, fromHour: c.fromHour, toHour: c.toHour, staff: c.staff };
      if (c.kind === "owner_off") return { kind: c.kind, days: c.days, fromHour: c.fromHour, toHour: c.toHour, cover: c.cover };
      if (c.kind === "set_price")
        return {
          kind: c.kind,
          priceChange: c.percent / 100,
          ...(c.scope === "part" ? { salesShare: { value: c.sharePercent / 100, source: "user_provided" as const } } : {}),
        };
      if (c.closed) return { kind: c.kind, days: c.days };
      const own = c.newHourCovers;
      return {
        kind: c.kind,
        days: c.days,
        open: c.open,
        close: c.close,
        ...(own
          ? { newHourCovers: { value: { low: own.low, mode: (own.low + own.high) / 2, high: own.high }, source: "user_provided" as const } }
          : {}),
      };
    }),
  };
}
