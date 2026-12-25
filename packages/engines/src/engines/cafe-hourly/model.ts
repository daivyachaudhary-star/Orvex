import type { AssumptionRecord, InputSource, Range, SourcedNumber, SourcedUncertain } from "../../core/provenance";
import { toRange } from "../../core/provenance";
import type { Slot, Warning } from "../../core/engine";
import { WEEKDAYS, type CafeInput, type CafeScenario, type Weekday } from "./schema";

/* ------------------------------------------------------------------ */
/* 1. Resolve inputs: fill defaults, record every assumption used.    */
/* ------------------------------------------------------------------ */

export const UNCERTAIN_KEYS = [
  "demandLevel",
  "avgTicketNet",
  "foodCostShare",
  "coversPerStaffHour",
  "closedHourRecapture",
  "newHourDemandFactor",
  "runningCostPerOpenHour",
  "waitPatienceMinutes",
  "slowServiceLoss",
] as const;
/** Service-quality assumptions (v0.3.0). Drawn after everything else so other draws match earlier versions. */
export const SERVICE_KEYS = ["waitPatienceMinutes", "slowServiceLoss"] as const;
export type UncertainKey = (typeof UNCERTAIN_KEYS)[number];

export interface ResolvedParams {
  ranges: Record<UncertainKey, Range>;
  /** Present only when the scenario changes prices. */
  pricing?: ResolvedPricing;
  /** Present only when the scenario takes the owner off the floor (owner_off). */
  owner?: { hourValue: Range };
  hourlyNoiseCv: number;
  staffHourlyCost: number;
  fixedCostsWeekly: number;
  minStaffWhenOpen: number;
  assumptions: AssumptionRecord[];
}

export interface ResolvedPricing {
  /** e.g. 0.1 for +10%. */
  priceChange: number;
  /** Share of today's net sales the changed items make up. 1 = whole menu. */
  salesShare: Range;
  /** Negative: % change in items sold per 1% price change. */
  elasticity: Range;
}

export const PRICE_KEYS = ["priceElasticity", "priceSalesShare"] as const;

/**
 * Adds the owner's hour value when the scenario has an owner_off change. Without the owner's own number
 * the default is tied to what a staff hour costs: half to double it, most likely the same.
 */
export function resolveOwner(input: CafeInput, scenario: CafeScenario, p: ResolvedParams): void {
  if (!scenario.changes.some((c) => c.kind === "owner_off")) return;
  const cur = input.business.currency;
  const given = input.assumptions.ownerHourValue;
  if (given) {
    p.assumptions.push(record("ownerHourValue", given.value, given.source, given.basis, cur));
    p.owner = { hourValue: toRange(given.value) };
    return;
  }
  const w = p.staffHourlyCost;
  const value = { low: r2(w * 0.5), mode: r2(w), high: r2(w * 2) };
  p.assumptions.push(record("ownerHourValue", value, "default", DEFAULTS.ownerHourValue.basis, cur));
  p.owner = { hourValue: value };
}
export type PriceKey = (typeof PRICE_KEYS)[number];

interface Meta {
  label: string;
  unit: string;
}

const META: Record<UncertainKey | PriceKey | "ownerHourValue" | "hourlyNoiseCv" | "staffHourlyCost" | "fixedCostsWeekly" | "minStaffWhenOpen", Meta> = {
  demandLevel: { label: "Real traffic vs stated demand curve", unit: "multiplier" },
  avgTicketNet: { label: "Average spend per cover (net of VAT)", unit: "CUR" },
  foodCostShare: { label: "Food and drink cost share", unit: "share of revenue" },
  coversPerStaffHour: { label: "Covers one staff member serves per hour", unit: "covers/staff-hour" },
  closedHourRecapture: { label: "Customers of a closed hour who come another hour", unit: "share" },
  newHourDemandFactor: { label: "New hour's traffic vs nearest existing hour", unit: "share" },
  runningCostPerOpenHour: { label: "Running cost per open hour", unit: "CUR/hour" },
  waitPatienceMinutes: { label: "Wait after which customers start to give up", unit: "minutes" },
  slowServiceLoss: { label: "Customers lost when the wait is too long (walk away or come back less)", unit: "share" },
  hourlyNoiseCv: { label: "Week-to-week variation per hour", unit: "coefficient of variation" },
  staffHourlyCost: { label: "Loaded cost per staff hour", unit: "CUR/hour" },
  fixedCostsWeekly: { label: "Fixed costs per week", unit: "CUR/week" },
  minStaffWhenOpen: { label: "Minimum staff while open", unit: "staff" },
  priceElasticity: { label: "How strongly customers react to price (price elasticity)", unit: "% sold per 1% price" },
  priceSalesShare: { label: "Share of sales the repriced items make up", unit: "share of sales" },
  ownerHourValue: { label: "What one hour of the owner's own time is worth to them", unit: "CUR/hour" },
};

/**
 * Platform defaults. [I'm guessing] on every value below unless its own comment names a study:
 * placeholders until till data replaces them. Each one says so in its basis.
 */
export const DEFAULTS = {
  foodCostShare: { value: { low: 0.27, mode: 0.3, high: 0.34 }, basis: "Typical café food-and-drink cost share; placeholder until owner or accounts data" },
  coversPerStaffHour: { value: { low: 15, mode: 20, high: 26 }, basis: "Counter-service throughput guess; replace with the owner's busiest-hour till count per person" },
  closedHourRecapture: { value: { low: 0.1, mode: 0.25, high: 0.4 }, basis: "Guess: most customers of a closed hour go elsewhere; no café-specific data" },
  newHourDemandFactor: { value: { low: 0.3, mode: 0.5, high: 0.7 }, basis: "Guess: a new hour starts well below the nearest existing hour while customers learn of it" },
  runningCostPerOpenHour: { value: { low: 2, mode: 4, high: 6 }, basis: "Guess for utilities and consumables per open hour; replace with energy bills" },
  /**
   * [I'm guessing]: no study found that measures how many minutes a café counter customer waits. The shape
   * (losses grow steeply as staff get busy) comes from queueing theory; the owner should replace the number
   * from what they see at the counter.
   */
  waitPatienceMinutes: {
    value: { low: 3, mode: 5, high: 8 },
    basis: "Guess: how long a counter customer waits before the queue puts them off; no café-specific data",
  },
  /**
   * Bracketed by two studies, neither of a café (v0.6.0). Each end is the share that makes this model,
   * at the 5-minute patience above, lose what the study saw.
   *
   * Low, 0.1: Lu, Musalem, Olivares & Schilkrut (2013, Management Science 59:1743), a supermarket deli
   * counter. No measurable loss up to 5 people in line; 10 to 15 people cuts purchases from 30% to 27%.
   * With their 1.31 minutes a customer and about 2 staff, the loss is about 0%, 4% and 14% after 3.3, 6.5
   * and 9.8 minutes. Fitting loss × (1 − e^(−wait ÷ 5)) to those gives 0.10. The 4% step for 5 to 10 people
   * is read from their coefficients and is less certain than the 10 to 15 step. It counts that visit
   * only, not customers who come back less often, and shoppers already in a store have less choice.
   *
   * High, 0.6 (unchanged): US drive-through burger chains. The trade rule of 1% of sales per 7 seconds is
   * 8.6% a minute, which is 0.43 here; Allon, Federgruen & Pierson (2011, M&SOM 13:489) estimate at least
   * that much, without having sales data, so the top stays above it.
   *
   * [I'm guessing] on the middle, 0.2: a café customer can walk next door more easily than a deli shopper
   * and has less riding on seconds than a drive-through. No study places it.
   */
  slowServiceLoss: {
    value: { low: 0.1, mode: 0.2, high: 0.6 },
    basis: "Range from studies of a supermarket deli counter (Lu et al. 2013) and US drive-throughs (Allon et al. 2011), not cafés; the middle is a guess",
  },
  /**
   * [I'm guessing]: only the owner knows what their hour is worth (rest, family, a second job, work on the
   * business instead of in it). Tied to the staff hour cost so the answer reads "worth it if your hour is
   * worth more than a staff hour costs"; the range is wide on purpose.
   */
  ownerHourValue: {
    basis: "Guess: an hour of your own time valued at about what a staff hour costs you (half to double). Only you know what it is worth to you; set your own",
  },
  hourlyNoiseCv: { value: 0.15, basis: "Guess for normal week-to-week swing in one hour's covers" },
  minStaffWhenOpen: { value: 1, basis: "Someone must be on the floor while open" },
  demandLevelVerified: { value: { low: 0.95, mode: 1, high: 1.05 }, basis: "Demand curve is from till data; ±5% for drift since the export" },
  demandLevelEstimated: { value: { low: 0.85, mode: 1, high: 1.15 }, basis: "Demand curve includes owner estimates; ±15% until till data replaces it" },
  /**
   * [Most likely] a fair starting range, [I'm guessing] for any one café. Andreyeva, Long & Brownell
   * (2010, Am J Public Health 100:216, doi:10.2105/AJPH.2008.151415) review 13 US estimates for
   * "food away from home": mean -0.81, range -0.23 to -1.76. Those are whole-category numbers;
   * a single café competes with the one next door, so its own customers can react more strongly,
   * hence the low end of -2.0.
   */
  priceElasticity: {
    value: { low: -2, mode: -0.8, high: -0.2 },
    basis: "Studies of eating out average -0.8 (range -0.2 to -1.8, Andreyeva et al. 2010); one café can be more sensitive. A guess about your customers until you test a price",
  },
} as const;

/**
 * Constant-elasticity demand on the repriced items: items sold × (1 + priceChange)^elasticity.
 * The lost (or gained) items come as fewer (or more) customers; the rest of the menu is untouched.
 * Returns the multiplier on customers and on spend per customer. Food cost per customer does not
 * change, because ingredients cost the same whatever the menu price.
 */
export function priceFactors(priceChange: number, salesShare: number, elasticity: number): { volume: number; spend: number; itemsSold: number } {
  const itemsSold = Math.pow(1 + priceChange, elasticity);
  const volume = 1 - salesShare + salesShare * itemsSold;
  const spend = (1 - salesShare + salesShare * (1 + priceChange) * itemsSold) / volume;
  return { volume, spend, itemsSold };
}

/** Adds the price assumptions to the resolved parameters when the scenario has a price change. */
export function resolvePricing(input: CafeInput, scenario: CafeScenario, p: ResolvedParams): void {
  const change = scenario.changes.find((c) => c.kind === "set_price");
  if (!change || change.kind !== "set_price") return;
  const cur = input.business.currency;
  const given = input.assumptions.priceElasticity;
  const elasticity = given ? toRange(given.value) : DEFAULTS.priceElasticity.value;
  p.assumptions.push(
    given
      ? record("priceElasticity", given.value, given.source, given.basis, cur)
      : record("priceElasticity", DEFAULTS.priceElasticity.value, "default", DEFAULTS.priceElasticity.basis, cur),
  );
  const share = change.salesShare;
  if (share) p.assumptions.push(record("priceSalesShare", share.value, share.source, share.basis, cur));
  p.pricing = { priceChange: change.priceChange, salesShare: share ? toRange(share.value) : { low: 1, mode: 1, high: 1 }, elasticity };
}

function record(
  key: keyof typeof META,
  value: number | Range,
  source: InputSource,
  basis: string | undefined,
  currency: string,
): AssumptionRecord {
  const m = META[key];
  return {
    key,
    label: m.label,
    value,
    unit: m.unit.replace("CUR", currency),
    source,
    ...(basis ? { basis } : {}),
  };
}

export function resolveParams(input: CafeInput): ResolvedParams {
  const cur = input.business.currency;
  const assumptions: AssumptionRecord[] = [];
  const a = input.assumptions;

  const uncertain = (key: UncertainKey, given: SourcedUncertain | undefined, def: { value: Range; basis: string }): Range => {
    if (given) {
      assumptions.push(record(key, given.value, given.source, given.basis, cur));
      return toRange(given.value);
    }
    assumptions.push(record(key, def.value, "default", def.basis, cur));
    return def.value;
  };
  const certain = (key: keyof typeof META, given: SourcedNumber | undefined, def?: { value: number; basis: string }): number => {
    if (given) {
      assumptions.push(record(key, given.value, given.source, given.basis, cur));
      return given.value;
    }
    assumptions.push(record(key, def!.value, "default", def!.basis, cur));
    return def!.value;
  };

  const allDemandVerified = input.demand.every((d) => d.source === "verified");
  const ranges: Record<UncertainKey, Range> = {
    demandLevel: uncertain("demandLevel", a.demandLevel, allDemandVerified ? DEFAULTS.demandLevelVerified : DEFAULTS.demandLevelEstimated),
    avgTicketNet: uncertain("avgTicketNet", input.avgTicketNet, { value: { low: 0, mode: 0, high: 0 }, basis: "" }),
    foodCostShare: uncertain("foodCostShare", input.foodCostShare, DEFAULTS.foodCostShare),
    coversPerStaffHour: uncertain("coversPerStaffHour", a.coversPerStaffHour, DEFAULTS.coversPerStaffHour),
    closedHourRecapture: uncertain("closedHourRecapture", a.closedHourRecapture, DEFAULTS.closedHourRecapture),
    newHourDemandFactor: uncertain("newHourDemandFactor", a.newHourDemandFactor, DEFAULTS.newHourDemandFactor),
    runningCostPerOpenHour: uncertain("runningCostPerOpenHour", input.runningCostPerOpenHour, DEFAULTS.runningCostPerOpenHour),
    waitPatienceMinutes: uncertain("waitPatienceMinutes", a.waitPatienceMinutes, DEFAULTS.waitPatienceMinutes),
    slowServiceLoss: uncertain("slowServiceLoss", a.slowServiceLoss, DEFAULTS.slowServiceLoss),
  };

  return {
    ranges,
    hourlyNoiseCv: certain("hourlyNoiseCv", a.hourlyNoiseCv, DEFAULTS.hourlyNoiseCv),
    staffHourlyCost: certain("staffHourlyCost", input.staffHourlyCost),
    fixedCostsWeekly: certain("fixedCostsWeekly", input.fixedCostsWeekly),
    minStaffWhenOpen: certain("minStaffWhenOpen", input.minStaffWhenOpen, DEFAULTS.minStaffWhenOpen),
    assumptions,
  };
}

/* ------------------------------------------------------------------ */
/* 2. Week plan: which hours are open and staffed, before and after.  */
/* ------------------------------------------------------------------ */

export type Grid<T> = T[][]; // [dayIndex 0..6][hour 0..23]
const grid = <T>(fill: T): Grid<T> => WEEKDAYS.map(() => Array.from({ length: 24 }, () => fill));
const dayIdx = (d: Weekday) => WEEKDAYS.indexOf(d);

export interface WeekState {
  open: Grid<boolean>;
  staff: Grid<number>;
}

export interface NewHourDemand {
  /** Base covers of the nearest baseline-open hour that day (used with the default factor). */
  anchorCovers: number;
  /** Owner's own estimate for this new hour, if given. */
  ownEstimate?: Range;
}

export interface WeekPlan {
  /** Stated covers per hour, only where the baseline is open. */
  baseCovers: Grid<number>;
  baseline: WeekState;
  scenario: WeekState;
  /** Hours open in the scenario but not in the baseline. */
  newHours: Map<string, NewHourDemand>;
  /** Scenario hours the owner no longer works on the floor (owner_off). Each one is paid at a staff hour's cost. */
  ownerOff: Grid<boolean>;
  warnings: Warning[];
}

export function buildBaseline(input: CafeInput): { state: WeekState; baseCovers: Grid<number>; warnings: Warning[] } {
  const warnings: Warning[] = [];
  const open = grid(false);
  for (const b of input.openingHours.value)
    for (const d of b.days) for (let h = b.open; h < b.close; h++) open[dayIdx(d)]![h] = true;

  const staff = grid(0);
  for (const b of input.staffing.value)
    for (const d of b.days) for (let h = b.fromHour; h < b.toHour; h++) staff[dayIdx(d)]![h] = b.staff;

  const baseCovers = grid(0);
  let ignored = 0;
  for (const b of input.demand)
    for (const d of b.days)
      b.coversByHour.forEach((c, h) => {
        if (open[dayIdx(d)]![h]) baseCovers[dayIdx(d)]![h] = c;
        else ignored += c;
      });
  if (ignored > 0)
    warnings.push({
      code: "DEMAND_OUTSIDE_HOURS",
      severity: "info",
      message: `${round1(ignored)} weekly covers fall in closed hours and were ignored.`,
      params: { count: round1(ignored) },
    });

  const unstaffed: Slot[] = [];
  WEEKDAYS.forEach((d, i) => {
    for (let h = 0; h < 24; h++) if (open[i]![h] && staff[i]![h] === 0) unstaffed.push({ day: d, hour: h });
  });
  if (unstaffed.length)
    warnings.push({
      code: "OPEN_WITHOUT_STAFF",
      severity: "serious",
      message: `Baseline has open hours with no staff: ${slotList(unstaffed)}. Those hours serve nobody.`,
      params: { count: unstaffed.length, slots: unstaffed },
    });

  return { state: { open, staff }, baseCovers, warnings };
}

export function buildPlan(input: CafeInput, scenario: CafeScenario, minStaff: number): WeekPlan {
  const { state: baseline, baseCovers, warnings } = buildBaseline(input);
  const open = baseline.open.map((r) => [...r]);
  const staff = baseline.staff.map((r) => [...r]);
  const ownEstimates = new Map<string, Range>();
  const ownerOff = grid(false);
  const ownerSkipped: Slot[] = [];
  let estimatedDefault = false;

  for (const c of scenario.changes) {
    if (c.kind === "set_price") continue; // prices change demand, not the week's shape; see evaluateWeek
    for (const d of c.days) {
      const i = dayIdx(d);
      if (c.kind === "owner_off") {
        for (let h = c.fromHour; h < c.toHour; h++) {
          if (ownerOff[i]![h]) continue;
          // The owner can only step out of an hour they work: open, with someone on shift.
          if (!open[i]![h] || staff[i]![h]! < 1) {
            if (open[i]![h]) ownerSkipped.push({ day: d, hour: h });
            continue;
          }
          ownerOff[i]![h] = true;
          // Nobody takes over: one fewer person serves. Labour cost is unchanged, see evaluateWeek.
          if (c.cover === "none") staff[i]![h] = staff[i]![h]! - 1;
        }
      } else if (c.kind === "set_hours") {
        for (let h = 0; h < 24; h++) {
          const nowOpen = c.open !== undefined && h >= c.open && h < c.close!;
          if (open[i]![h] && !nowOpen) staff[i]![h] = 0; // closing an hour sends its staff home
          if (!open[i]![h] && nowOpen) staff[i]![h] = Math.max(staff[i]![h]!, minStaff);
          open[i]![h] = nowOpen;
          if (nowOpen && !baseline.open[i]![h] && c.newHourCovers) ownEstimates.set(`${i}:${h}`, toRange(c.newHourCovers.value));
        }
      } else {
        for (let h = c.fromHour; h < c.toHour; h++) staff[i]![h] = c.staff;
        const closed = [];
        for (let h = c.fromHour; h < c.toHour; h++) if (!open[i]![h] && c.staff > 0) closed.push(h);
        if (closed.length)
          warnings.push({
            code: "STAFF_IN_CLOSED_HOURS",
            severity: "info",
            message: `${d}: staff scheduled in closed hours ${closed.map((h) => `${pad(h)}:00`).join(", ")} (counted as cost, e.g. prep or cleaning).`,
            params: { day: d, hours: closed },
          });
      }
    }
  }

  const newHours = new Map<string, NewHourDemand>();
  const thin: Slot[] = [];
  WEEKDAYS.forEach((d, i) => {
    for (let h = 0; h < 24; h++) {
      if (open[i]![h] && staff[i]![h]! < minStaff) thin.push({ day: d, hour: h });
      if (open[i]![h] && !baseline.open[i]![h]) {
        const own = ownEstimates.get(`${i}:${h}`);
        const anchor = nearestOpenCovers(baseline.open[i]!, baseCovers[i]!, h);
        if (!own) estimatedDefault = true;
        if (!own && anchor === null)
          warnings.push({
            code: "NEW_DAY_NO_ANCHOR",
            severity: "serious",
            message: `${d} ${pad(h)}:00 opens on a day with no existing hours; assumed the café's average open hour. Give newHourCovers for a better answer.`,
            params: { day: d, hours: [h] },
          });
        newHours.set(`${i}:${h}`, {
          anchorCovers: anchor ?? averageOpenCovers(baseline.open, baseCovers),
          ...(own ? { ownEstimate: own } : {}),
        });
      }
    }
  });
  if (thin.length && scenario.changes.length)
    warnings.push({
      code: "BELOW_MIN_STAFF",
      severity: "caution",
      message: `Scenario has open hours below the minimum staff: ${slotList(thin)}.`,
      params: { count: thin.length, slots: thin },
    });
  if (ownerSkipped.length)
    warnings.push({
      code: "OWNER_OFF_NOBODY_ON_SHIFT",
      severity: "info",
      message: `Skipped open hours with nobody on shift, so the owner cannot be working there: ${slotList(ownerSkipped)}.`,
      params: { count: ownerSkipped.length, slots: ownerSkipped },
    });
  if (estimatedDefault)
    warnings.push({
      code: "NEW_HOURS_ESTIMATED",
      severity: "caution",
      message: "Newly opened hours have no data; their traffic is a default share of the nearest hour. This is the weakest number in the result.",
    });

  return { baseCovers, baseline, scenario: { open, staff }, newHours, ownerOff, warnings };
}

function nearestOpenCovers(open: boolean[], covers: number[], h: number): number | null {
  for (let dist = 1; dist < 24; dist++) {
    for (const k of [h - dist, h + dist]) if (k >= 0 && k < 24 && open[k]) return covers[k]!;
  }
  return null;
}

function averageOpenCovers(open: Grid<boolean>, covers: Grid<number>): number {
  let sum = 0;
  let n = 0;
  open.forEach((row, i) => row.forEach((o, h) => o && ((sum += covers[i]![h]!), n++)));
  return n ? sum / n : 0;
}

/* ------------------------------------------------------------------ */
/* 3. Evaluate one week for one set of drawn values. Deterministic.   */
/* ------------------------------------------------------------------ */

export type Draw = Record<UncertainKey, number> & {
  /** Standard-normal noise per [day][hour], shared by baseline and scenario. */
  noise: Grid<number> | null;
  /** Drawn own estimates for new hours, keyed "day:hour". */
  newHourOwn: Map<string, number>;
  /** Drawn price assumptions; only when the scenario changes prices. */
  price?: { elasticity: number; salesShare: number };
  /** Drawn value of one owner hour; only when the scenario has an owner_off change. */
  ownerHourValue?: number;
};

export interface HourRow {
  day: Weekday;
  hour: number;
  open: boolean;
  staff: number;
  demand: number;
  capacity: number;
  served: number;
  /** Customers lost because the café was too busy: long waits plus demand beyond capacity. */
  lostToCapacity: number;
  /** The part of lostToCapacity lost to longer waits than today (walk-aways, fewer return visits). Negative = won back. */
  lostToWaits: number;
  revenue: number;
  labourCost: number;
  /** Revenue minus food cost, labour and running cost for this hour. Excludes fixed costs. */
  contribution: number;
}

export interface WeekTotals {
  revenue: number;
  foodCost: number;
  labourCost: number;
  runningCost: number;
  fixedCosts: number;
  contribution: number;
  operatingProfit: number;
  coversServed: number;
  /** Lost because the café was too busy: long waits plus demand beyond capacity (v0.3.0: waits included). */
  coversLostToCapacity: number;
  /** The part of coversLostToCapacity lost to longer waits than today. Zero in the baseline; negative = won back. */
  coversLostToWaits: number;
  coversLostToClosedHours: number;
  labourShareOfRevenue: number;
  /** Net sales per customer served. */
  avgSpendPerCover: number;
  openHours: number;
  staffHours: number;
  /** Hours a week the owner no longer works on the floor (v0.4.0). Zero in the baseline. */
  ownerHoursFreed: number;
  /** Those hours at the owner's own hour value. Not cash; never part of operating profit. */
  ownerTimeValue: number;
  /** Operating profit plus ownerTimeValue: the owner's whole trade, cash and time together. */
  profitWithOwnerTime: number;
}

export function evaluateWeek(
  plan: WeekPlan,
  which: "baseline" | "scenario",
  p: ResolvedParams,
  draw: Draw,
  withRows = false,
): { totals: WeekTotals; rows: HourRow[] } {
  const state = which === "baseline" ? plan.baseline : plan.scenario;
  const cv = p.hourlyNoiseCv;
  const pf =
    which === "scenario" && p.pricing && draw.price
      ? priceFactors(p.pricing.priceChange, draw.price.salesShare, draw.price.elasticity)
      : { volume: 1, spend: 1 };
  const noiseAt = (i: number, h: number) => (draw.noise ? Math.max(0, 1 + cv * draw.noise[i]![h]!) : 1);
  const rows: HourRow[] = [];
  const t: WeekTotals = {
    revenue: 0, foodCost: 0, labourCost: 0, runningCost: 0, fixedCosts: p.fixedCostsWeekly, contribution: 0,
    operatingProfit: 0, coversServed: 0, coversLostToCapacity: 0, coversLostToWaits: 0, coversLostToClosedHours: 0,
    labourShareOfRevenue: 0, avgSpendPerCover: 0, openHours: 0, staffHours: 0,
    ownerHoursFreed: 0, ownerTimeValue: 0, profitWithOwnerTime: 0,
  };

  WEEKDAYS.forEach((day, i) => {
    const demand = new Array<number>(24).fill(0);
    /** Today's customers per hour, before any change: today's queue losses are measured against these. */
    const todayDemand = new Array<number>(24).fill(0);
    let closedDemand = 0;
    for (let h = 0; h < 24; h++) {
      const stated = plan.baseCovers[i]![h]!;
      const natural = stated * draw.demandLevel * noiseAt(i, h);
      if (plan.baseline.open[i]![h]) todayDemand[h] = natural;
      if (plan.baseline.open[i]![h] && state.open[i]![h]) demand[h] = natural;
      else if (plan.baseline.open[i]![h]) closedDemand += natural;
      else if (state.open[i]![h]) {
        const key = `${i}:${h}`;
        const nh = plan.newHours.get(key)!;
        const level = draw.newHourOwn.has(key)
          ? draw.newHourOwn.get(key)!
          : nh.anchorCovers * draw.newHourDemandFactor * draw.demandLevel;
        demand[h] = level * noiseAt(i, h);
      }
    }
    // A share of customers from closed hours come in during the day's remaining baseline hours.
    const keptHours = [...Array(24).keys()].filter((h) => plan.baseline.open[i]![h] && state.open[i]![h]);
    const keptDemand = keptHours.reduce((s, h) => s + demand[h]!, 0);
    const recaptured = keptDemand > 0 ? closedDemand * draw.closedHourRecapture : 0;
    for (const h of keptHours) demand[h]! += recaptured * (demand[h]! / keptDemand);
    t.coversLostToClosedHours += closedDemand - recaptured;
    // A price change moves how many customers come in every open hour.
    if (pf.volume !== 1) for (let h = 0; h < 24; h++) demand[h]! *= pf.volume;

    for (let h = 0; h < 24; h++) {
      const isOpen = state.open[i]![h]!;
      const staff = state.staff[i]![h]!;
      const d = isOpen ? demand[h]! : 0;
      const capacity = staff * draw.coversPerStaffHour;
      // Service quality: customers who would wait longer than their patience are partly lost. The stated
      // customer numbers are what the café serves today, so today's waits are already in them: only the
      // change in waits against today counts. Negative = customers won back by shorter waits.
      const mu = draw.coversPerStaffHour;
      const patience = draw.waitPatienceMinutes / 60;
      const waitLoss = (dem: number, st: number) => (dem > 0 ? dem * longWaitShare(dem, st, mu, patience) * draw.slowServiceLoss : 0);
      const todayStaff = plan.baseline.staff[i]![h]!;
      const lostToWaits = isOpen ? waitLoss(d, staff) - waitLoss(todayDemand[h]!, todayStaff) : 0;
      const served = Math.min(d - lostToWaits, capacity);
      const revenue = served * draw.avgTicketNet * pf.spend;
      const food = served * draw.avgTicketNet * draw.foodCostShare;
      // Today the owner is one of the people on shift and draws no wage for it: in an hour they step out of,
      // either a paid person takes their place (same staff, one more paid hour) or nobody does (one fewer
      // person; the one gone was unpaid). Both pay one more staff hour than staff × cost.
      const ownerOut = which === "scenario" && isOpen && plan.ownerOff[i]![h]!;
      const labour = (staff + (ownerOut ? 1 : 0)) * p.staffHourlyCost;
      if (ownerOut) t.ownerHoursFreed += 1;
      const running = isOpen ? draw.runningCostPerOpenHour : 0;

      t.revenue += revenue;
      t.foodCost += food;
      t.labourCost += labour;
      t.runningCost += running;
      t.coversServed += served;
      t.coversLostToCapacity += Math.max(0, d - served);
      t.coversLostToWaits += lostToWaits;
      t.openHours += isOpen ? 1 : 0;
      t.staffHours += staff;

      if (withRows && (isOpen || staff > 0))
        rows.push({
          day, hour: h, open: isOpen, staff,
          demand: round1(d), capacity: round1(capacity), served: round1(served), lostToCapacity: round1(Math.max(0, d - served)), lostToWaits: round1(lostToWaits),
          revenue: round2(revenue), labourCost: round2(labour), contribution: round2(revenue - food - labour - running),
        });
    }
  });

  t.contribution = t.revenue - t.foodCost - t.labourCost - t.runningCost;
  t.operatingProfit = t.contribution - t.fixedCosts;
  t.labourShareOfRevenue = t.revenue > 0 ? t.labourCost / t.revenue : 0;
  t.avgSpendPerCover = t.coversServed > 0 ? t.revenue / t.coversServed : 0;
  t.ownerTimeValue = t.ownerHoursFreed * (draw.ownerHourValue ?? 0);
  t.profitWithOwnerTime = t.operatingProfit + t.ownerTimeValue;
  return { totals: t, rows };
}

/**
 * Share of an hour's customers who give up because the wait runs past their patience, from the
 * M/M/c+M queue (Erlang-A): random arrivals at `demand` per hour, `staff` servers each serving
 * `perStaffHour` an hour, and each waiting customer leaving at rate 1/`patienceHours` (patience
 * varies from person to person, averaging `patienceHours`). Share = (leaving rate × average queue) ÷ arrivals.
 *
 * Why not the plain M/M/c tail (v0.3.0 to v0.4.0): that queue assumes nobody leaves, so near full
 * capacity its waits grow without limit and it said almost everyone waits too long, while the person
 * on shift sat partly idle. With 21 customers an hour and one person who serves 20, it lost a third of
 * them and served 14. Here the people who leave shorten the queue, so the person on shift stays busy:
 * the same hour serves about 18 and loses about a third of what it lost before.
 *
 * [Most likely] right in shape: this is the standard queue for impatient customers.
 * [I'm guessing] on size: real counters serve more evenly than this assumes (shorter waits) but
 * customers arrive in bursts (longer waits).
 */
export function longWaitShare(demand: number, staff: number, perStaffHour: number, patienceHours: number): number {
  if (demand <= 0 || perStaffHour <= 0) return 0;
  if (staff <= 0) return 1;
  if (patienceHours <= 0) return demand > 0 ? erlangBlock(demand / perStaffHour, staff) : 0;
  const leave = 1 / patienceHours;
  // Stationary distribution of a birth–death chain, in relative terms: p(n) = p(n−1) · λ / (departures at n).
  let p = 1;
  let total = 1;
  let queued = 0;
  for (let n = 1; n < 2000; n++) {
    p *= demand / (Math.min(n, staff) * perStaffHour + Math.max(0, n - staff) * leave);
    total += p;
    if (n > staff) queued += (n - staff) * p;
    if (n > staff && p < 1e-12 * total) break;
  }
  return Math.min(1, (leave * (queued / total)) / demand);
}

/** Erlang B: with no patience at all, a customer who finds everyone busy leaves. */
function erlangBlock(a: number, staff: number): number {
  let b = 1;
  for (let k = 1; k <= staff; k++) b = (a * b) / (k + a * b);
  return b;
}

const pad = (h: number) => String(h).padStart(2, "0");
export const slotList = (s: Slot[]) => `${s.slice(0, 6).map((x) => `${x.day} ${pad(x.hour)}:00`).join(", ")}${s.length > 6 ? "…" : ""}`;
const round1 = (x: number) => Math.round(x * 10) / 10;
const round2 = (x: number) => Math.round(x * 100) / 100;

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Every uncertain assumption at its most-likely value, no week-to-week noise. */
export function mostLikelyDraw(p: ResolvedParams, plan: WeekPlan): Draw {
  const d = Object.fromEntries(UNCERTAIN_KEYS.map((k) => [k, p.ranges[k].mode])) as Record<UncertainKey, number>;
  const newHourOwn = new Map<string, number>();
  for (const [k, nh] of plan.newHours) if (nh.ownEstimate) newHourOwn.set(k, nh.ownEstimate.mode);
  const price = p.pricing ? { elasticity: p.pricing.elasticity.mode, salesShare: p.pricing.salesShare.mode } : undefined;
  return { ...d, noise: null, newHourOwn, ...(price ? { price } : {}), ...(p.owner ? { ownerHourValue: p.owner.hourValue.mode } : {}) };
}

