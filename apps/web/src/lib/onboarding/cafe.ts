/**
 * Café onboarding: the owner's answers → provenance-tagged facts → engine input.
 * Every skipped answer becomes a regional default tagged "default" (shown as "Assumed").
 */
import { z } from "zod";
import { cafeHourly, type Range } from "@platform/engines";
import { indexFacts, type FactInput, type MaybeRange } from "../facts";
import { MenuSchema } from "../sales/menu";
import { FoundSchema } from "../lookup/types";
import { foundHoursBasis } from "../lookup/basis";

// ------------------------------------------------------------------ answers

const Hour = z.number().int().min(0).max(23);
const EndHour = z.number().int().min(1).max(24);
export const DayHoursSchema = z.union([
  z.literal("closed"),
  z.object({ open: Hour, close: EndHour }).refine((h) => h.close > h.open, { message: "Closing time must be after opening time" }),
]);
export type DayHours = z.infer<typeof DayHoursSchema>;

export const DAY_TYPES = ["weekday", "saturday", "sunday"] as const;
export type DayType = (typeof DAY_TYPES)[number];

export const REGIONS = ["EE", "OTHER_EU"] as const;
export type Region = (typeof REGIONS)[number];

export const GOAL_KINDS = [
  "more_profit",
  "fewer_owner_hours",
  "cut_costs",
  "more_customers",
  "right_opening_hours",
  "right_staffing",
] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

const Money = z.number().positive().max(10_000_000);
const PerDayPair = z.object({ weekday: z.number().min(0).max(10_000), weekend: z.number().min(0).max(10_000) });
const StaffPair = z.object({ weekday: z.number().int().min(1).max(50), weekend: z.number().int().min(1).max(50) });

/** null = the owner skipped the question; a regional default is used instead. */
export const CafeAnswersSchema = z.object({
  businessName: z.string().trim().min(1, "Please enter a name").max(120),
  region: z.enum(REGIONS),
  city: z.string().trim().min(1, "Please enter the town or city").max(80),
  openingHours: z.object({ weekday: DayHoursSchema, saturday: DayHoursSchema, sunday: DayHoursSchema }).nullable(),
  customersPerDay: PerDayPair.nullable(),
  avgSpendGross: z.number().positive().max(500).nullable(),
  revenueMonthlyGross: Money.nullable(),
  staffOnShift: StaffPair.nullable(),
  staffHourlyCost: z.number().positive().max(200).nullable(),
  fixedCostsMonthly: Money.nullable(),
  foodCostPercent: z.number().min(1).max(90).nullable(),
  /**
   * Survival numbers. No default for either: a made-up cash balance or rent would make a runway look
   * real when it isn't. Absent or null = the owner didn't say; the survival check asks for them.
   */
  rentMonthly: z.number().min(0).max(10_000_000).nullable().optional(),
  cashReserves: z.number().min(0).max(100_000_000).nullable().optional(),
  goals: z.array(z.enum(GOAL_KINDS)).max(GOAL_KINDS.length),
  /** Optional product list; becomes the menu used by sales tracking. */
  menu: MenuSchema.optional(),
  /** What the owner confirmed on "Is this you?" (business register, places on a map). Absent = skipped. */
  found: FoundSchema.optional(),
});
export type CafeAnswers = z.infer<typeof CafeAnswersSchema>;

// ------------------------------------------------------------------ regional defaults

export interface RegionDefaults {
  label: string;
  country: string | null;
  currency: string;
  timezone: string;
  vatRate: { value: number; basis: string };
  basis: string;
  openingHours: Record<DayType, DayHours>;
  customersPerDay: { weekday: Range; weekend: Range };
  avgSpendGross: Range;
  staffOnShift: { weekday: number; weekend: number };
  staffHourlyCost: number;
  fixedCostsMonthly: number;
  foodCostShare: Range;
}

const PLACEHOLDER = "Placeholder for a small café, not yet checked against real cafés. Replace it with your own number.";

/**
 * Starting assumptions. These are guesses, labelled as such everywhere they are used.
 * Phase 0 interviews and till data must replace them.
 */
export const REGION_DEFAULTS: Record<Region, RegionDefaults> = {
  EE: {
    label: "Estonia",
    country: "EE",
    currency: "EUR",
    timezone: "Europe/Tallinn",
    vatRate: { value: 0.24, basis: "Estonian standard VAT rate, 24% since July 2025. Check with your accountant." },
    basis: `${PLACEHOLDER} (Estonia)`,
    openingHours: { weekday: { open: 8, close: 18 }, saturday: { open: 9, close: 17 }, sunday: { open: 10, close: 16 } },
    customersPerDay: { weekday: { low: 70, mode: 120, high: 180 }, weekend: { low: 80, mode: 140, high: 220 } },
    avgSpendGross: { low: 6, mode: 8, high: 11 },
    staffOnShift: { weekday: 2, weekend: 2 },
    staffHourlyCost: 14,
    fixedCostsMonthly: 3000,
    foodCostShare: { low: 0.28, mode: 0.32, high: 0.38 },
  },
  OTHER_EU: {
    label: "Elsewhere in the EU",
    country: null,
    currency: "EUR",
    timezone: "Europe/Berlin",
    vatRate: { value: 0.2, basis: "Rough EU average VAT; your country's rate for cafés may differ. Check with your accountant." },
    basis: `${PLACEHOLDER} (generic EU)`,
    openingHours: { weekday: { open: 8, close: 18 }, saturday: { open: 9, close: 17 }, sunday: { open: 10, close: 16 } },
    customersPerDay: { weekday: { low: 70, mode: 120, high: 180 }, weekend: { low: 80, mode: 140, high: 220 } },
    avgSpendGross: { low: 6, mode: 9, high: 12 },
    staffOnShift: { weekday: 2, weekend: 2 },
    staffHourlyCost: 18,
    fixedCostsMonthly: 3500,
    foodCostShare: { low: 0.28, mode: 0.32, high: 0.38 },
  },
};

/** Typical café day: morning and lunch peaks. Relative weights per clock hour, index 0 = 00:00. */
export const DEFAULT_DAY_SHAPE: number[] = [
  0, 0, 0, 0, 0, 0, 0.5, 1.0, 1.6, 1.4, 1.0, 1.3, 1.8, 1.6, 1.0, 1.0, 0.9, 0.7, 0.5, 0.4, 0.3, 0.2, 0.1, 0.1,
];
const SHAPE_BASIS = "Typical café day with morning and lunch peaks. Not your own data: hourly till data would replace it.";

/**
 * Basis texts are stored in English (the audit record). For display, a known basis maps to a
 * translation code; an unknown one is shown as stored.
 */
export function basisCode(basis: string): "placeholder" | "vatEE" | "vatEU" | "dayShape" | null {
  if (basis.startsWith(PLACEHOLDER)) return "placeholder";
  if (basis === REGION_DEFAULTS.EE.vatRate.basis) return "vatEE";
  if (basis === REGION_DEFAULTS.OTHER_EU.vatRate.basis) return "vatEU";
  if (basis === SHAPE_BASIS) return "dayShape";
  return null;
}

// ------------------------------------------------------------------ answers → facts

export const CAFE_FACT_KEYS = {
  openingHours: "opening_hours",
  customersPerDay: "customers_per_day",
  avgSpendGross: "avg_spend_gross",
  vatRate: "vat_rate",
  revenueMonthlyGross: "revenue_monthly_gross",
  staffOnShift: "staff_on_shift",
  staffHourlyCost: "staff_hourly_cost",
  fixedCostsMonthly: "fixed_costs_monthly",
  foodCostShare: "food_cost_share",
  dayShape: "demand_day_shape",
  /** Optional, added from the profile later. Without them the engine uses its defaults. */
  coversPerStaffHour: "covers_per_staff_hour",
  runningCostPerOpenHour: "running_cost_per_open_hour",
  /** Minutes in the queue before customers start to give up. */
  waitPatienceMinutes: "wait_patience_minutes",
  /** Share of customers facing a too-long wait whom the café loses (walk away or come back less). */
  slowServiceLoss: "slow_service_loss",
  /** Result of the owner's own price test: { priceChange, itemsSoldChange } as shares (0.1 = +10%). */
  priceTest: "price_test",
  /** What one hour of the owner's own time is worth to them, in the business currency. Not cash. */
  ownerHourValue: "owner_hour_value",
  /** Rent per month: part of the fixed costs. Never defaulted. */
  rentMonthly: "rent_monthly",
  /** Fixed costs other than rent, per month. With rent, the two replace fixed_costs_monthly. Never defaulted. */
  otherFixedMonthly: "other_fixed_costs_monthly",
  /** Money the business can fall back on today (bank, overdraft the owner counts on). Never defaulted. */
  cashReserves: "cash_reserves",
} as const;

/** Facts that are never given a default: missing until the owner enters them. */
export const NEVER_DEFAULTED = [CAFE_FACT_KEYS.rentMonthly, CAFE_FACT_KEYS.otherFixedMonthly, CAFE_FACT_KEYS.cashReserves] as const;

/** How much wider than the point estimate a two-week price test is treated: ±50%. [I'm guessing] on the width. */
export const PRICE_TEST_SPREAD = 0.5;
export const priceTestBasis = (pricePct: number, itemsPct: number) =>
  `Your price test: price ${pricePct > 0 ? "+" : ""}${pricePct}%, items sold ${itemsPct > 0 ? "+" : ""}${itemsPct}%. Widened ±50% because a short test is noisy.`;
export const PRICE_TEST_BASIS_RE = /^Your price test: price ([+-]?[\d.]+)%, items sold ([+-]?[\d.]+)%\. Widened ±50% because a short test is noisy\.$/;

/**
 * Elasticity from one price test: ln(1 + items change) / ln(1 + price change), kept between -10 and 0.
 * A test where a rise sold more (or a cut sold fewer) is noise; it counts as "nobody reacted" (0).
 */
export function elasticityFromTest(priceChange: number, itemsSoldChange: number): number {
  const e = Math.log(1 + itemsSoldChange) / Math.log(1 + priceChange);
  return Math.min(0, Math.max(-10, e));
}

/** Turn answers into facts. `today` is the as-of date for owner answers (YYYY-MM-DD). */
export function buildCafeFacts(answers: CafeAnswers, today: string): FactInput[] {
  const d = REGION_DEFAULTS[answers.region];
  const K = CAFE_FACT_KEYS;
  const facts: FactInput[] = [];
  const add = (key: string, unit: string, own: unknown, fallback: unknown) =>
    facts.push(own !== null ? { key, unit, value: own, source: "user_provided", asOf: today } : { key, unit, value: fallback, source: "default", basis: d.basis });

  add(K.openingHours, "hours", answers.openingHours, d.openingHours);
  // Hours prefilled from a map and kept unchanged: still the owner's answer, but say where it came from.
  const hf = answers.found?.hoursFrom;
  if (hf && answers.openingHours && JSON.stringify(hf.hours) === JSON.stringify(answers.openingHours))
    facts[facts.length - 1]!.basis = foundHoursBasis(hf.provider, hf.ref, answers.found!.on, hf.raw);
  add(K.customersPerDay, "customers/day", answers.customersPerDay, d.customersPerDay);
  add(K.avgSpendGross, `${d.currency}/customer incl. VAT`, answers.avgSpendGross, d.avgSpendGross);
  facts.push({ key: K.vatRate, unit: "share", value: d.vatRate.value, source: "default", basis: d.vatRate.basis });
  // No default for revenue: it is only a cross-check, and a made-up figure would check nothing.
  if (answers.revenueMonthlyGross !== null)
    facts.push({ key: K.revenueMonthlyGross, unit: `${d.currency}/month incl. VAT`, value: answers.revenueMonthlyGross, source: "user_provided", asOf: today });
  add(K.staffOnShift, "people", answers.staffOnShift, d.staffOnShift);
  add(K.staffHourlyCost, `${d.currency}/staff-hour`, answers.staffHourlyCost, d.staffHourlyCost);
  add(K.fixedCostsMonthly, `${d.currency}/month`, answers.fixedCostsMonthly, d.fixedCostsMonthly);
  add(K.foodCostShare, "share", answers.foodCostPercent === null ? null : answers.foodCostPercent / 100, d.foodCostShare);
  // Survival numbers: stored only when the owner gave them.
  if (answers.rentMonthly != null)
    facts.push({ key: K.rentMonthly, unit: `${d.currency}/month`, value: answers.rentMonthly, source: "user_provided", asOf: today });
  if (answers.cashReserves != null)
    facts.push({ key: K.cashReserves, unit: d.currency, value: answers.cashReserves, source: "user_provided", asOf: today });
  facts.push({ key: K.dayShape, unit: "relative weight by hour", value: DEFAULT_DAY_SHAPE, source: "default", basis: SHAPE_BASIS });
  return facts;
}

// ------------------------------------------------------------------ cross-check

const WEEKS_PER_MONTH = 52 / 12;

function mode(v: MaybeRange): number {
  return typeof v === "number" ? v : v.mode;
}

/**
 * Do customers × spend roughly match the revenue the owner gave?
 * Returns both monthly figures when they are more than 30% apart, else null.
 */
export function revenueCrossCheck(answers: CafeAnswers): { implied: number; given: number } | null {
  if (answers.revenueMonthlyGross === null || answers.customersPerDay === null || answers.avgSpendGross === null) return null;
  const hours = answers.openingHours ?? REGION_DEFAULTS[answers.region].openingHours;
  const weekdays = hours.weekday === "closed" ? 0 : 5;
  const weekendDays = (hours.saturday === "closed" ? 0 : 1) + (hours.sunday === "closed" ? 0 : 1);
  const weekly = answers.customersPerDay.weekday * weekdays + answers.customersPerDay.weekend * weekendDays;
  const implied = weekly * WEEKS_PER_MONTH * answers.avgSpendGross;
  const ratio = implied / answers.revenueMonthlyGross;
  if (ratio > 0.7 && ratio < 1.3) return null;
  return { implied: Math.round(implied), given: answers.revenueMonthlyGross };
}

// ------------------------------------------------------------------ facts → engine input

/**
 * Weekly fixed costs for the engine. When the owner has given both rent and other fixed costs, those two
 * replace the single fixed-costs figure; otherwise the single figure is used (rent alone doesn't change it).
 */
function fixedWeekly(byKey: Map<string, FactInput>, fixedF: FactInput): { value: number; source: "verified" | "user_provided" | "default"; basis?: string; asOf?: string } {
  const rent = byKey.get(CAFE_FACT_KEYS.rentMonthly);
  const other = byKey.get(CAFE_FACT_KEYS.otherFixedMonthly);
  if (rent && other) {
    const asOf = [rent.asOf, other.asOf].filter(Boolean).sort().at(-1);
    return {
      value: (((rent.value as number) + (other.value as number)) * 12) / 52,
      source: rent.source === "verified" && other.source === "verified" ? "verified" : "user_provided",
      basis: RENT_PLUS_OTHER_BASIS,
      ...(asOf ? { asOf } : {}),
    };
  }
  return { ...prov(fixedF, WEEKLY_FIXED_BASIS), value: ((fixedF.value as number) * 12) / 52 };
}

/** The survival numbers the owner has given, or null for each one they haven't. Never filled in by us. */
export function survivalFacts(facts: FactInput[]): { rentMonthly: number | null; otherFixedMonthly: number | null; cashReserves: number | null; fixedMonthly: number | null; fixedFrom: "rent_plus_other" | "fixed" | null } {
  const byKey = indexFacts(facts);
  const n = (k: string) => {
    const v = byKey.get(k)?.value;
    return typeof v === "number" ? v : null;
  };
  const rent = n(CAFE_FACT_KEYS.rentMonthly);
  const other = n(CAFE_FACT_KEYS.otherFixedMonthly);
  const fixed = n(CAFE_FACT_KEYS.fixedCostsMonthly);
  return {
    rentMonthly: rent,
    otherFixedMonthly: other,
    cashReserves: n(CAFE_FACT_KEYS.cashReserves),
    fixedMonthly: rent !== null && other !== null ? rent + other : fixed,
    fixedFrom: rent !== null && other !== null ? "rent_plus_other" : fixed !== null ? "fixed" : null,
  };
}

/** Basis texts added when owner answers are converted for the engine. Exported so screens can translate them. */
export const OWN_DEMAND_BASIS = "Your daily customers, spread over the day with a typical café pattern (assumed).";
export const WEEKLY_FIXED_BASIS = "Your monthly figure × 12 ÷ 52.";
export const RENT_PLUS_OTHER_BASIS = "Your rent plus your other fixed costs, × 12 ÷ 52.";
export const netSpendBasis = (vatPercent: number, vatAssumed: boolean) =>
  `Your average spend minus VAT at ${vatPercent}% (${vatAssumed ? "assumed" : "yours"}).`;
export const NET_SPEND_BASIS_RE = /^Your average spend minus VAT at ([\d.]+)% \((assumed|yours)\)\.$/;

type EngineInput = z.input<typeof cafeHourly.CafeInputSchema>;
type SourcedOut = { source: "verified" | "user_provided" | "default"; basis?: string; asOf?: string };

const DAYS_OF: Record<DayType, Array<(typeof cafeHourly.WEEKDAYS)[number]>> = {
  weekday: ["mon", "tue", "wed", "thu", "fri"],
  saturday: ["sat"],
  sunday: ["sun"],
};

function prov(f: FactInput, basisIfOwn?: string): SourcedOut {
  return {
    source: f.source,
    ...(f.source === "default" ? { basis: f.basis } : basisIfOwn ? { basis: basisIfOwn } : {}),
    ...(f.asOf ? { asOf: f.asOf } : {}),
  };
}

function scale(v: MaybeRange, k: number): MaybeRange {
  return typeof v === "number" ? v * k : { low: v.low * k, mode: v.mode * k, high: v.high * k };
}

/**
 * Build the café engine's input from stored facts. Throws if a required fact is missing.
 * The result is validated against the engine's own schema.
 */
export function cafeFactsToEngineInput(
  business: { name: string; currency: string; timezone?: string | null },
  facts: FactInput[],
): cafeHourly.CafeInput {
  const byKey = indexFacts(facts);
  const K = CAFE_FACT_KEYS;
  const need = (key: string) => {
    const f = byKey.get(key);
    if (!f) throw new Error(`Missing fact: ${key}`);
    return f;
  };

  const hoursF = need(K.openingHours);
  const customersF = need(K.customersPerDay);
  const spendF = need(K.avgSpendGross);
  const vatF = need(K.vatRate);
  const staffF = need(K.staffOnShift);
  const wageF = need(K.staffHourlyCost);
  const fixedF = need(K.fixedCostsMonthly);
  const foodF = need(K.foodCostShare);
  const shapeF = need(K.dayShape);

  const hours = hoursF.value as Record<DayType, DayHours>;
  const customers = customersF.value as Record<"weekday" | "weekend", MaybeRange>;
  const staff = staffF.value as Record<"weekday" | "weekend", number>;
  const shape = shapeF.value as number[];
  const vat = vatF.value as number;

  const openDays = DAY_TYPES.filter((t) => hours[t] !== "closed");
  if (openDays.length === 0) throw new Error("The café is closed every day");

  const curveFor = (t: DayType): number[] => {
    const h = hours[t] as { open: number; close: number };
    const daily = mode(customers[t === "weekday" ? "weekday" : "weekend"]);
    const w = shape.map((x, i) => (i >= h.open && i < h.close ? x : 0));
    let total = w.reduce((a, b) => a + b, 0);
    // An opening window the shape gives no weight to (a night café): spread evenly.
    if (total === 0) {
      w.forEach((_, i) => (w[i] = i >= h.open && i < h.close ? 1 : 0));
      total = h.close - h.open;
    }
    return w.map((x) => (daily * x) / total);
  };

  const demandBasis = customersF.source === "default" ? `${customersF.basis} Spread over the day with a typical café pattern.` : OWN_DEMAND_BASIS;

  const input: EngineInput = {
    business: { name: business.name, currency: business.currency, ...(business.timezone ? { timezone: business.timezone } : {}) },
    openingHours: {
      ...prov(hoursF),
      value: openDays.map((t) => {
        const h = hours[t] as { open: number; close: number };
        return { days: DAYS_OF[t], open: h.open, close: h.close };
      }),
    },
    demand: openDays.map((t) => ({
      days: DAYS_OF[t],
      coversByHour: curveFor(t),
      source: customersF.source,
      basis: demandBasis,
      ...(customersF.asOf ? { asOf: customersF.asOf } : {}),
    })),
    staffing: {
      ...prov(staffF),
      value: openDays.map((t) => {
        const h = hours[t] as { open: number; close: number };
        return { days: DAYS_OF[t], fromHour: h.open, toHour: h.close, staff: staff[t === "weekday" ? "weekday" : "weekend"] };
      }),
    },
    avgTicketNet: {
      ...prov(spendF, netSpendBasis(Math.round(vat * 1000) / 10, vatF.source === "default")),
      value: scale(spendF.value as MaybeRange, 1 / (1 + vat)),
    },
    foodCostShare: { ...prov(foodF), value: foodF.value as MaybeRange },
    staffHourlyCost: { ...prov(wageF), value: wageF.value as number },
    fixedCostsWeekly: fixedWeekly(byKey, fixedF),
    assumptions: {},
  };

  // Default customer numbers are a range: carry that uncertainty into the engine as demand level.
  const assumptions: NonNullable<EngineInput["assumptions"]> = {};
  const c = customers.weekday;
  if (customersF.source === "default" && typeof c !== "number") {
    assumptions.demandLevel = { value: { low: c.low / c.mode, mode: 1, high: c.high / c.mode }, source: "default", basis: `${customersF.basis} Range of daily customers.` };
  }
  // Optional owner numbers replace the engine's own defaults.
  const throughput = byKey.get(K.coversPerStaffHour);
  if (throughput) assumptions.coversPerStaffHour = { ...prov(throughput), value: throughput.value as MaybeRange };
  const patience = byKey.get(K.waitPatienceMinutes);
  if (patience) assumptions.waitPatienceMinutes = { ...prov(patience), value: patience.value as MaybeRange };
  const serviceLoss = byKey.get(K.slowServiceLoss);
  if (serviceLoss) assumptions.slowServiceLoss = { ...prov(serviceLoss), value: serviceLoss.value as MaybeRange };
  const ownerValue = byKey.get(K.ownerHourValue);
  if (ownerValue) assumptions.ownerHourValue = { ...prov(ownerValue), value: ownerValue.value as MaybeRange };
  const running = byKey.get(K.runningCostPerOpenHour);
  if (running) input.runningCostPerOpenHour = { ...prov(running), value: running.value as MaybeRange };
  const test = byKey.get(K.priceTest);
  if (test) {
    const v = test.value as { priceChange: number; itemsSoldChange: number };
    const e = elasticityFromTest(v.priceChange, v.itemsSoldChange);
    const r4 = (x: number) => Math.round(x * 10000) / 10000;
    const pct = (x: number) => Math.round(x * 1000) / 10;
    assumptions.priceElasticity = {
      source: test.source,
      basis: priceTestBasis(pct(v.priceChange), pct(v.itemsSoldChange)),
      ...(test.asOf ? { asOf: test.asOf } : {}),
      value: { low: r4(Math.max(-10, e * (1 + PRICE_TEST_SPREAD))), mode: r4(e), high: r4(e * (1 - PRICE_TEST_SPREAD)) },
    };
  }
  input.assumptions = assumptions;

  return cafeHourly.CafeInputSchema.parse(input);
}
