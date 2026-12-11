/**
 * Daily sales and leftovers: averages, best days, top products, waste, and a suggested
 * quantity to make per product and weekday.
 *
 * Not a simulation: everything here is arithmetic on what the business recorded. It is
 * industry-agnostic (anything sold in countable units), pure and deterministic.
 *
 * The suggested quantity is an ESTIMATE from the business's own history, never a forecast:
 * it is the middle-to-upper part of what sold on the same weekday recently. Days that sold
 * out hide real demand (the item might have sold more), so those are flagged, not guessed.
 */

export const SALES_ANALYSIS_VERSION = "0.1.0";

/** 0 = Monday … 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface SalesProduct {
  id: string;
  name: string;
  /** Menu price incl. VAT, if known. Used only for revenue figures. */
  unitPrice?: number | null;
  /** Prepared before it is sold (pastries, sandwiches), so leftovers are possible. Made-to-order items have no waste. */
  madeAhead: boolean;
}

/** Where a day's numbers came from: typed in, a till export file, or straight from a connected till. */
export type SalesOrigin = "manual" | "csv" | "till";

export interface SalesEntry {
  /** Calendar day, YYYY-MM-DD, in the business's own time zone. */
  day: string;
  productId: string;
  sold: number;
  /** Left unsold at closing. null = not counted (or made to order). */
  unsold: number | null;
  origin?: SalesOrigin;
}

export interface SalesOptions {
  /** The day the suggestion is for, YYYY-MM-DD. */
  forDay: string;
  /** Recorded days needed before any suggestion is shown. Default 14. */
  minDaysForSuggestions?: number;
  /** Same-weekday records a product needs before its suggestion is shown. Default 3. */
  minSameWeekday?: number;
  /** How many recent same-weekdays feed a suggestion. Default 6. */
  lookbackWeeks?: number;
}

export interface WeekdayStat {
  weekday: Weekday;
  daysRecorded: number;
  avgUnits: number;
  /** From priced products only; see `revenueComplete`. null when no product has a price. */
  avgRevenue: number | null;
}

export interface ProductStat {
  productId: string;
  name: string;
  daysRecorded: number;
  totalSold: number;
  avgSoldPerDay: number;
  revenue: number | null;
  /** sold / (sold + unsold) over days where leftovers were counted. null = never counted. */
  sellThrough: number | null;
  /** unsold / (sold + unsold): the share of what was made that was not sold. */
  wasteRate: number | null;
  totalUnsold: number | null;
  /** Days with leftovers counted and zero left: demand on those days may have been higher. */
  soldOutDays: number;
  /** Best weekday for this product by average units sold, if at least 2 of that weekday are recorded. */
  bestWeekday: Weekday | null;
}

export type Suggestion =
  | {
      productId: string;
      name: string;
      status: "estimate";
      /** Make between low and high. Whole units. */
      low: number;
      high: number;
      /** Median of what was made (sold + left) on this weekday, if leftovers were counted. */
      usuallyMade: number | null;
      /** Median left over on this weekday. */
      usuallyLeft: number | null;
      basedOnDays: number;
      /** Sold out on at least half of those days: real demand is probably above this range. */
      oftenSoldOut: boolean;
      source: "estimate";
    }
  | { productId: string; name: string; status: "not_enough_data"; have: number; need: number };

export interface SalesInsights {
  version: string;
  daysRecorded: number;
  firstDay: string | null;
  lastDay: string | null;
  /** Recorded days still needed before suggestions appear (0 = ready). */
  daysUntilSuggestions: number;
  weekdays: WeekdayStat[];
  /** Weekday with the highest average units sold (needs 2+ recorded days of it). */
  bestWeekday: Weekday | null;
  /** Highest average units per recorded day first. */
  products: ProductStat[];
  totals: { sold: number; unsold: number | null; wasteRate: number | null; revenueComplete: boolean };
  forDay: string;
  forWeekday: Weekday;
  suggestions: Suggestion[];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function weekdayOf(day: string): Weekday {
  if (!DAY_RE.test(day)) throw new Error(`not a YYYY-MM-DD day: ${day}`);
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`not a real day: ${day}`);
  return ((d.getUTCDay() + 6) % 7) as Weekday;
}

/** Add whole days to a YYYY-MM-DD day. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function quantile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo]! + (s[hi]! - s[lo]!) * (idx - lo);
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

function validate(entries: SalesEntry[]) {
  for (const e of entries) {
    weekdayOf(e.day);
    if (!Number.isFinite(e.sold) || e.sold < 0) throw new Error(`sold must be 0 or more (${e.productId} ${e.day})`);
    if (e.unsold !== null && (!Number.isFinite(e.unsold) || e.unsold < 0)) throw new Error(`unsold must be 0 or more (${e.productId} ${e.day})`);
  }
}

export function analyzeSales(products: SalesProduct[], entries: SalesEntry[], opts: SalesOptions): SalesInsights {
  validate(entries);
  const minDays = opts.minDaysForSuggestions ?? 14;
  const minSame = opts.minSameWeekday ?? 3;
  const lookback = opts.lookbackWeeks ?? 6;
  const forWeekday = weekdayOf(opts.forDay);
  const byId = new Map(products.map((p) => [p.id, p]));

  // Only entries for known products, and only before the day being suggested for.
  // One entry per product and day: the last one given wins.
  const keyed = new Map<string, SalesEntry>();
  for (const e of entries) if (byId.has(e.productId) && e.day < opts.forDay) keyed.set(`${e.day}|${e.productId}`, e);
  const rows = [...keyed.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.productId.localeCompare(b.productId)));

  const days = [...new Set(rows.map((e) => e.day))].sort();
  const anyPriced = products.some((p) => p.unitPrice != null);
  const revenueComplete = products.length > 0 && products.every((p) => p.unitPrice != null);
  const price = (id: string) => byId.get(id)?.unitPrice ?? null;

  // ---- per weekday (units summed over all products per day, then averaged over days)
  const dayUnits = new Map<string, number>();
  const dayRevenue = new Map<string, number>();
  for (const e of rows) {
    dayUnits.set(e.day, (dayUnits.get(e.day) ?? 0) + e.sold);
    const p = price(e.productId);
    if (p != null) dayRevenue.set(e.day, (dayRevenue.get(e.day) ?? 0) + e.sold * p);
  }
  const weekdays: WeekdayStat[] = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => {
    const ds = days.filter((d) => weekdayOf(d) === weekday);
    const units = ds.reduce((s, d) => s + (dayUnits.get(d) ?? 0), 0);
    const rev = ds.reduce((s, d) => s + (dayRevenue.get(d) ?? 0), 0);
    return {
      weekday,
      daysRecorded: ds.length,
      avgUnits: ds.length ? r2(units / ds.length) : 0,
      avgRevenue: ds.length && anyPriced ? r2(rev / ds.length) : null,
    };
  });
  const best = (stats: Array<{ weekday: Weekday; n: number; avg: number }>) => {
    const ok = stats.filter((w) => w.n >= 2);
    if (ok.length === 0) return null;
    return ok.reduce((a, b) => (b.avg > a.avg ? b : a)).weekday;
  };
  const bestWeekday = best(weekdays.map((w) => ({ weekday: w.weekday, n: w.daysRecorded, avg: w.avgUnits })));

  // ---- per product
  const productStats: ProductStat[] = products.map((p) => {
    const mine = rows.filter((e) => e.productId === p.id);
    const totalSold = mine.reduce((s, e) => s + e.sold, 0);
    const counted = p.madeAhead ? mine.filter((e) => e.unsold !== null) : [];
    const soldCounted = counted.reduce((s, e) => s + e.sold, 0);
    const unsold = counted.reduce((s, e) => s + (e.unsold ?? 0), 0);
    const made = soldCounted + unsold;
    const perWeekday = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => {
      const w = mine.filter((e) => weekdayOf(e.day) === weekday);
      return { weekday, n: w.length, avg: w.length ? w.reduce((s, e) => s + e.sold, 0) / w.length : 0 };
    });
    return {
      productId: p.id,
      name: p.name,
      daysRecorded: mine.length,
      totalSold,
      avgSoldPerDay: mine.length ? r2(totalSold / mine.length) : 0,
      revenue: p.unitPrice != null ? r2(totalSold * p.unitPrice) : null,
      sellThrough: counted.length && made > 0 ? r3(soldCounted / made) : null,
      wasteRate: counted.length && made > 0 ? r3(unsold / made) : null,
      totalUnsold: counted.length ? unsold : null,
      soldOutDays: counted.filter((e) => e.unsold === 0 && e.sold > 0).length,
      bestWeekday: best(perWeekday),
    };
  });
  productStats.sort((a, b) => b.avgSoldPerDay - a.avgSoldPerDay || b.totalSold - a.totalSold || a.name.localeCompare(b.name));

  // ---- totals (waste over made-ahead products with leftovers counted)
  const countedRows = rows.filter((e) => byId.get(e.productId)!.madeAhead && e.unsold !== null);
  const totalUnsold = countedRows.reduce((s, e) => s + (e.unsold ?? 0), 0);
  const madeCounted = countedRows.reduce((s, e) => s + e.sold + (e.unsold ?? 0), 0);

  // ---- suggestions for forDay
  const daysUntilSuggestions = Math.max(0, minDays - days.length);
  const suggestions: Suggestion[] = products
    .filter((p) => p.madeAhead)
    .map((p): Suggestion => {
      const same = rows.filter((e) => e.productId === p.id && weekdayOf(e.day) === forWeekday).slice(-lookback);
      if (daysUntilSuggestions > 0 || same.length < minSame) {
        return { productId: p.id, name: p.name, status: "not_enough_data", have: same.length, need: minSame };
      }
      const sold = same.map((e) => e.sold);
      const counted = same.filter((e) => e.unsold !== null);
      const soldOut = counted.filter((e) => e.unsold === 0 && e.sold > 0).length;
      const low = Math.round(quantile(sold, 0.5));
      const high = Math.max(low, Math.ceil(quantile(sold, 0.8)));
      return {
        productId: p.id,
        name: p.name,
        status: "estimate",
        low,
        high,
        usuallyMade: counted.length ? Math.round(quantile(counted.map((e) => e.sold + (e.unsold ?? 0)), 0.5)) : null,
        usuallyLeft: counted.length ? Math.round(quantile(counted.map((e) => e.unsold ?? 0), 0.5)) : null,
        basedOnDays: same.length,
        oftenSoldOut: counted.length > 0 && soldOut * 2 >= counted.length,
        source: "estimate",
      };
    });

  return {
    version: SALES_ANALYSIS_VERSION,
    daysRecorded: days.length,
    firstDay: days[0] ?? null,
    lastDay: days.at(-1) ?? null,
    daysUntilSuggestions,
    weekdays,
    bestWeekday,
    products: productStats,
    totals: {
      sold: rows.reduce((s, e) => s + e.sold, 0),
      unsold: countedRows.length ? totalUnsold : null,
      wasteRate: madeCounted > 0 ? r3(totalUnsold / madeCounted) : null,
      revenueComplete,
    },
    forDay: opts.forDay,
    forWeekday,
    suggestions,
  };
}

/**
 * Deterministic sample data for demo mode: a small café's last `weeks` weeks up to (not including) `until`.
 * Clearly fake; never mixed with a real business's records.
 */
export function sampleCafeSales(until: string, weeks = 5): { products: SalesProduct[]; entries: SalesEntry[] } {
  const products: SalesProduct[] = [
    { id: "sample-cinnamon-bun", name: "Cinnamon bun", unitPrice: 3.2, madeAhead: true },
    { id: "sample-croissant", name: "Croissant", unitPrice: 2.8, madeAhead: true },
    { id: "sample-sandwich", name: "Chicken sandwich", unitPrice: 6.5, madeAhead: true },
    { id: "sample-soup", name: "Soup of the day", unitPrice: 5.9, madeAhead: true },
    { id: "sample-cake", name: "Carrot cake slice", unitPrice: 4.5, madeAhead: true },
    { id: "sample-latte", name: "Latte", unitPrice: 3.9, madeAhead: false },
  ];
  // Base units sold per weekday (Mon..Sun) and how many the café habitually makes.
  const base: Record<string, { sold: number[]; made: number }> = {
    "sample-cinnamon-bun": { sold: [18, 17, 19, 20, 26, 34, 28], made: 30 },
    "sample-croissant": { sold: [22, 21, 22, 23, 27, 30, 24], made: 30 },
    "sample-sandwich": { sold: [14, 15, 15, 16, 18, 9, 6], made: 18 },
    "sample-soup": { sold: [11, 12, 12, 13, 12, 6, 4], made: 15 },
    "sample-cake": { sold: [6, 6, 7, 7, 10, 14, 12], made: 12 },
    "sample-latte": { sold: [55, 52, 56, 58, 66, 80, 70], made: 0 },
  };
  let seed = 7;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed / 2147483648) * 2 - 1; // -1..1
  };
  const entries: SalesEntry[] = [];
  for (let i = weeks * 7; i >= 1; i--) {
    const day = addDays(until, -i);
    const wd = weekdayOf(day);
    for (const p of products) {
      const b = base[p.id]!;
      const demand = Math.max(0, Math.round(b.sold[wd]! * (1 + 0.15 * noise())));
      if (!p.madeAhead) {
        entries.push({ day, productId: p.id, sold: demand, unsold: null, origin: "manual" });
        continue;
      }
      const sold = Math.min(demand, b.made);
      entries.push({ day, productId: p.id, sold, unsold: b.made - sold, origin: "manual" });
    }
  }
  return { products, entries };
}
