/**
 * Profile numbers the owner can change after onboarding. Each change is stored as a new
 * version tagged "user_provided"; the old version is kept (the store supersedes it, never overwrites).
 * Client-safe: no server code.
 */
import { z } from "zod";
import type { Range } from "@platform/engines";
import { CAFE_FACT_KEYS, DayHoursSchema } from "../onboarding/cafe";
import type { FactInput } from "../facts";

const K = CAFE_FACT_KEYS;

/** How a fact is edited. "pair" = weekday and weekend values. */
/** money0: money where 0 is a real answer (no rent, no cash). */
export type EditKind = "hours" | "pair" | "pairInt" | "money" | "money0" | "percent" | "number" | "priceTest";

export interface EditableFact {
  key: string;
  kind: EditKind;
  /** Unit stored with the fact. CUR is replaced by the business currency. */
  unit: string;
  /** Form value (what the inputs hold) → stored value. Percent fields are entered as 0–100. */
  schema: z.ZodType<unknown>;
}

const Hours = z
  .object({ weekday: DayHoursSchema, saturday: DayHoursSchema, sunday: DayHoursSchema })
  .refine((h) => [h.weekday, h.saturday, h.sunday].some((d) => d !== "closed"), { message: "open at least one day" });
const Pair = z.object({ weekday: z.number().min(0).max(10_000), weekend: z.number().min(0).max(10_000) });
const PairInt = z.object({ weekday: z.number().int().min(1).max(50), weekend: z.number().int().min(1).max(50) });
const Money = (max: number) => z.number().positive().max(max);
const Percent = (min: number, max: number) => z.number().min(min).max(max).transform((p) => p / 100);
/** Entered as percentages; a price change under 2% is too small to read anything from two weeks of sales. */
const PriceTest = z
  .object({ priceChange: z.number().min(-50).max(100), itemsSoldChange: z.number().min(-95).max(200) })
  .refine((v) => Math.abs(v.priceChange) >= 2, { message: "price change too small to measure" })
  .transform((v) => ({ priceChange: v.priceChange / 100, itemsSoldChange: v.itemsSoldChange / 100 }));

export const EDITABLE: EditableFact[] = [
  { key: K.openingHours, kind: "hours", unit: "hours", schema: Hours },
  { key: K.customersPerDay, kind: "pair", unit: "customers/day", schema: Pair },
  { key: K.avgSpendGross, kind: "money", unit: "CUR/customer incl. VAT", schema: Money(500) },
  { key: K.revenueMonthlyGross, kind: "money", unit: "CUR/month incl. VAT", schema: Money(10_000_000) },
  { key: K.staffOnShift, kind: "pairInt", unit: "people", schema: PairInt },
  { key: K.staffHourlyCost, kind: "money", unit: "CUR/staff-hour", schema: Money(200) },
  { key: K.fixedCostsMonthly, kind: "money", unit: "CUR/month", schema: Money(10_000_000) },
  { key: K.foodCostShare, kind: "percent", unit: "share", schema: Percent(1, 90) },
  { key: K.vatRate, kind: "percent", unit: "share", schema: Percent(0, 40) },
  // Not asked at onboarding; the engine uses a default until the owner gives their own.
  { key: K.coversPerStaffHour, kind: "number", unit: "customers/staff-hour", schema: z.number().positive().max(200) },
  { key: K.runningCostPerOpenHour, kind: "money", unit: "CUR/hour", schema: z.number().min(0).max(1_000) },
  { key: K.waitPatienceMinutes, kind: "number", unit: "minutes", schema: z.number().positive().max(60) },
  { key: K.slowServiceLoss, kind: "percent", unit: "share", schema: Percent(0, 100) },
  { key: K.priceTest, kind: "priceTest", unit: "share change", schema: PriceTest },
  { key: K.ownerHourValue, kind: "money", unit: "CUR/hour", schema: z.number().min(0).max(1_000) },
  // Survival numbers: never defaulted. Rent and other fixed costs together replace the single fixed-costs figure.
  { key: K.rentMonthly, kind: "money0", unit: "CUR/month", schema: z.number().min(0).max(10_000_000) },
  { key: K.otherFixedMonthly, kind: "money0", unit: "CUR/month", schema: z.number().min(0).max(10_000_000) },
  { key: K.cashReserves, kind: "money0", unit: "CUR", schema: z.number().min(0).max(100_000_000) },
];

export const findEditable = (key: string) => EDITABLE.find((e) => e.key === key);

/** Optional facts the profile offers to add when they are missing. */
export const OPTIONAL_KEYS: string[] = [
  K.rentMonthly,
  K.otherFixedMonthly,
  K.cashReserves,
  K.revenueMonthlyGross,
  K.coversPerStaffHour,
  K.waitPatienceMinutes,
  K.slowServiceLoss,
  K.runningCostPerOpenHour,
  K.priceTest,
  K.ownerHourValue,
];

/** Engine assumption or input → the profile fact that sets it. */
export const ASSUMPTION_FACT: Record<string, string> = {
  openingHours: K.openingHours,
  staffing: K.staffOnShift,
  demand: K.customersPerDay,
  avgTicketNet: K.avgSpendGross,
  foodCostShare: K.foodCostShare,
  staffHourlyCost: K.staffHourlyCost,
  fixedCostsWeekly: K.fixedCostsMonthly,
  rentMonthly: K.rentMonthly,
  otherFixedMonthly: K.otherFixedMonthly,
  cashReserves: K.cashReserves,
  coversPerStaffHour: K.coversPerStaffHour,
  runningCostPerOpenHour: K.runningCostPerOpenHour,
  waitPatienceMinutes: K.waitPatienceMinutes,
  slowServiceLoss: K.slowServiceLoss,
  ownerHourValue: K.ownerHourValue,
  priceElasticity: K.priceTest,
};

const mid = (v: unknown): unknown => (typeof v === "object" && v !== null && "mode" in v ? (v as Range).mode : v);

/** The value to put in the form: the current value, or the middle of an assumed range. Percent as 0–100. */
export function formValue(e: EditableFact, current: unknown): unknown {
  if (current === undefined || current === null) return null;
  if (e.kind === "pair" || e.kind === "pairInt") {
    const c = current as Record<string, unknown>;
    return { weekday: mid(c.weekday), weekend: mid(c.weekend) };
  }
  if (e.kind === "percent") return Math.round((mid(current) as number) * 1000) / 10;
  if (e.kind === "priceTest") {
    const c = current as { priceChange: number; itemsSoldChange: number };
    return { priceChange: Math.round(c.priceChange * 1000) / 10, itemsSoldChange: Math.round(c.itemsSoldChange * 1000) / 10 };
  }
  return mid(current);
}

export type BuildResult = { ok: true; fact: FactInput } | { ok: false };

/** Form value → a new fact version, tagged as the owner's own. */
export function buildEditedFact(key: string, raw: unknown, currency: string, today: string): BuildResult {
  const e = findEditable(key);
  if (!e) return { ok: false };
  const parsed = e.schema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  return { ok: true, fact: { key, value: parsed.data, unit: e.unit.replace("CUR", currency), source: "user_provided", asOf: today } };
}
