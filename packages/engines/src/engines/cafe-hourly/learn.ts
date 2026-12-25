/**
 * Learning from the café's own recorded days: turns "a typical Tuesday from the profile" into "next Tuesday,
 * given how the last weeks really went", with a range as wide as the past misses were.
 *
 * Pure arithmetic on recorded days. For a target day, only days at least `horizonDays` earlier are used,
 * so a past day is predicted exactly as it could have been at the time.
 *
 * 1. Each past day's real figure ÷ the profile's figure for that day (log ratio).
 * 2. A weekday part (Saturdays run above the profile) and a level part (lately everything runs above it).
 *    The level forgets quickly (LEVEL_HALF_LIFE_DAYS) so a busy season is picked up within about a week.
 * 3. The range is the spread of this method's own earlier misses, topped up with an assumed spread
 *    (DEFAULT_SPREAD) that fades as real misses build up.
 *
 * [Most likely] right in shape. The constants were chosen on two public bakery tills (Edinburgh 2016–17 and
 * the first year of a French one), not on Orvex customers.
 */
export const DEFAULT_HORIZON_DAYS = 7;
/** Older days than this are ignored. */
export const LOOKBACK_DAYS = 120;
const LEVEL_HALF_LIFE_DAYS = 5;
const WEEKDAY_HALF_LIFE_DAYS = 56;
/** Records of a weekday it takes for its own pattern to outweigh the profile's. */
const WEEKDAY_PRIOR = 2;
/** Recorded days it takes for the recent level to outweigh the profile's. */
const LEVEL_PRIOR = 2;
/** A single freak day (holiday, party, till fault) counts at most this far, in log terms, from the usual. */
const FREAK_CLIP = 0.5;
/** Assumed day-to-day spread (standard deviation, log terms) until the café's own misses replace it. */
const DEFAULT_SPREAD = 0.22;
const RECENT_MISSES = 56;
/**
 * Tails left outside the range, each side. Slightly under 10% because past misses understate a season
 * change: with exactly 10% the range caught 71–83% of real days on the two tuning tills, not 80%.
 */
const TAIL = 0.08;

/** Standard-normal quantiles at 5%, 15% … 95%: ten made-up "misses" carrying the assumed spread. */
const PRIOR_MISSES = [-1.645, -1.036, -0.674, -0.385, -0.126, 0.126, 0.385, 0.674, 1.036, 1.645].map((z) => z * DEFAULT_SPREAD);

export interface LearnDay {
  /** YYYY-MM-DD. */
  day: string;
  /** The profile's most-likely figure for that day. */
  profile: number;
  /** What really happened, or null when not recorded. */
  actual: number | null;
}

export interface LearnedRange {
  p10: number;
  p50: number;
  p90: number;
  /** Recorded days the prediction learned from. 0 = the profile alone, with the assumed spread. */
  learnedFromDays: number;
}

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const quantile = (sorted: number[], p: number) => {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  return sorted[lo]! + (sorted[Math.ceil(i)]! - sorted[lo]!) * (i - lo);
};

/** A prediction for every day given, each from strictly earlier days only. Days must be sorted and unique. */
export function learnFromDays(days: LearnDay[], horizonDays = DEFAULT_HORIZON_DAYS): LearnedRange[] {
  if (!(horizonDays >= 1)) throw new Error("horizonDays must be at least 1");
  const all = days.map((d) => ({ t: dayNumber(d.day), ...d }));
  const known = all
    .filter((d) => d.actual !== null && d.actual > 0 && d.profile > 0)
    .map((d) => ({ t: d.t, wd: ((d.t % 7) + 7) % 7, r: Math.log(d.actual! / d.profile) }));
  const misses: Array<{ t: number; miss: number }> = [];

  return all.map((d) => {
    const past = known.filter((k) => k.t <= d.t - horizonDays && k.t >= d.t - LOOKBACK_DAYS);
    const shift = past.length ? shiftFrom(past, d.t) : 0;
    const p50 = d.profile * Math.exp(shift);
    // A miss is only known once its day is over, so the range too uses days before the horizon only.
    const seen = misses.filter((m) => m.t <= d.t - horizonDays).slice(-RECENT_MISSES).map((m) => m.miss);
    const spread = [...seen, ...PRIOR_MISSES].sort((a, b) => a - b);
    if (d.actual !== null && d.actual > 0 && d.profile > 0) misses.push({ t: d.t, miss: Math.log(d.actual / p50) });
    return {
      p50,
      p10: p50 * Math.min(1, Math.exp(quantile(spread, TAIL))),
      p90: p50 * Math.max(1, Math.exp(quantile(spread, 1 - TAIL))),
      learnedFromDays: past.length,
    };
  });
}

/** How far (log terms) the target day should sit from the profile, from earlier days' ratios. */
function shiftFrom(past: Array<{ t: number; wd: number; r: number }>, target: number): number {
  const recent = past.slice(-28).map((p) => p.r).sort((a, b) => a - b);
  const usual = quantile(recent, 0.5);
  const x = past.map((p) => ({ ...p, r: Math.min(usual + FREAK_CLIP, Math.max(usual - FREAK_CLIP, p.r)) }));
  const weekday = new Array<number>(7).fill(0);
  // Weekday pattern and local level are worked out from each other; three rounds settle it.
  for (let round = 0; round < 3; round++) {
    const local = x.map((p) => mean(x.filter((q) => Math.abs(q.t - p.t) <= 7).map((q) => q.r - weekday[q.wd]!)));
    for (let wd = 0; wd < 7; wd++) {
      let sum = 0;
      let weight = 0;
      x.forEach((p, i) => {
        if (p.wd !== wd) return;
        const w = 0.5 ** ((target - p.t) / WEEKDAY_HALF_LIFE_DAYS);
        sum += w * (p.r - local[i]!);
        weight += w;
      });
      weekday[wd] = sum / (weight + WEEKDAY_PRIOR);
    }
  }
  let sum = 0;
  let weight = 0;
  for (const p of x) {
    const w = 0.5 ** ((target - p.t) / LEVEL_HALF_LIFE_DAYS);
    sum += w * (p.r - weekday[p.wd]!);
    weight += w;
  }
  const level = (sum / weight) * (x.length / (x.length + LEVEL_PRIOR));
  return level + weekday[((target % 7) + 7) % 7]!;
}
