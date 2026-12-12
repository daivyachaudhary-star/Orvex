/**
 * "Find my business" at sign-up: search the business register and the map in parallel, never save anything.
 * The owner confirms what is theirs on the next screen; only that is sent back with the answers.
 */
import { searchGoogle, searchOsm, searchRegister, type Fetcher } from "./providers";
import type { LookupResult, PlaceMatch, SourceStatus } from "./types";

export interface LookupQuery {
  name: string;
  town: string;
  /** ISO country code, or null when the owner chose "elsewhere in the EU". */
  country: string | null;
  lang: string;
}

export interface LookupEnv {
  fetcher: Fetcher;
  googleKey?: string | undefined;
  nominatimUrl: string;
  /** Override for tests or a mirror; defaults to the register's public autocomplete. */
  registerUrl?: string | undefined;
  userAgent: string;
  referer?: string | undefined;
  gate: () => Promise<void>;
}

const status = <T,>(r: PromiseSettledResult<T[]>): SourceStatus =>
  r.status === "rejected" ? "unavailable" : r.value.length ? "ok" : "empty";

/** Best guesses first: in the owner's town, then a name close to what they typed. */
function rankPlaces(places: PlaceMatch[], name: string): PlaceMatch[] {
  const n = name.toLowerCase();
  const score = (p: PlaceMatch) =>
    (p.inTown ? 4 : 0) + (p.name.toLowerCase() === n ? 2 : p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase()) ? 1 : 0);
  return places.map((p, i) => ({ p, i, s: score(p) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p).slice(0, 12);
}

export async function lookupBusiness(q: LookupQuery, env: LookupEnv): Promise<LookupResult> {
  const name = q.name.trim(), town = q.town.trim();
  // The Estonian register only knows Estonian companies.
  const register = q.country === "EE" ? searchRegister(env.fetcher, name, town, env.registerUrl) : null;
  const osm = searchOsm(env.fetcher, name, town, {
    baseUrl: env.nominatimUrl, userAgent: env.userAgent, referer: env.referer, lang: q.lang, countryCode: q.country, gate: env.gate,
  });
  const google = env.googleKey ? searchGoogle(env.fetcher, env.googleKey, name, town, q.lang, q.country) : null;

  const [r, o, g] = await Promise.allSettled([register ?? Promise.resolve([]), osm, google ?? Promise.resolve([])]);
  for (const [label, res] of [["register", r], ["osm", o], ["google", g]] as const)
    if (res.status === "rejected") console.warn(`business lookup: ${label} failed:`, res.reason instanceof Error ? res.reason.message : res.reason);

  const places = [...(g.status === "fulfilled" ? g.value : []), ...(o.status === "fulfilled" ? o.value : [])];
  const providers: Array<"osm" | "google"> = google ? ["google", "osm"] : ["osm"];
  // If any map answered, "nothing found" is the honest summary; only all maps failing is "unavailable".
  const placeStatus: SourceStatus = places.length ? "ok" : o.status === "fulfilled" || (google && g.status === "fulfilled") ? "empty" : "unavailable";
  return {
    register: register ? { status: status(r), matches: r.status === "fulfilled" ? r.value : [] } : { status: "off", matches: [] },
    places: { status: placeStatus, matches: rankPlaces(places, name), providers },
  };
}

// ---------------------------------------------------------------- limits, kept in server memory

type Bucket = { n: number; resetAt: number };
const g = globalThis as unknown as { __orvexLookup?: { users: Map<string, Bucket>; day: Bucket; cache: Map<string, { at: number; result: LookupResult }>; nextNominatim: number } };
const state = (g.__orvexLookup ??= { users: new Map(), day: { n: 0, resetAt: 0 }, cache: new Map(), nextNominatim: 0 });

const HOUR = 3600_000;
export const CACHE_MS = 24 * HOUR;

export function userHourlyLimit(): number {
  const n = Number(process.env.LOOKUP_HOURLY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}
export function serverDailyLimit(): number {
  const n = Number(process.env.LOOKUP_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 500;
}

/**
 * Counts one lookup for this user and for the server. False when either limit is used up.
 * Kept in memory: each server instance counts on its own, which is enough to stop a runaway loop.
 */
export function takeLookup(userId: string, now = Date.now(), perUser = userHourlyLimit(), perDay = serverDailyLimit()): boolean {
  if (now >= state.day.resetAt) state.day = { n: 0, resetAt: now + 24 * HOUR };
  if (state.day.n >= perDay) return false;
  let b = state.users.get(userId);
  if (!b || now >= b.resetAt) b = { n: 0, resetAt: now + HOUR };
  if (b.n >= perUser) return false;
  b.n++;
  state.day.n++;
  state.users.set(userId, b);
  if (state.users.size > 10_000) for (const [k, v] of state.users) if (now >= v.resetAt) state.users.delete(k);
  return true;
}

/** Nominatim allows one request per second from the whole app. Each caller waits for its slot. */
export async function nominatimGate(minGapMs = 1100): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, state.nextNominatim);
  state.nextNominatim = slot + minGapMs;
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
}

export const cacheKey = (q: LookupQuery, google: boolean) =>
  [q.name, q.town, q.country ?? "-", q.lang, google ? "g" : ""].map((s) => s.trim().toLowerCase()).join("|");

export function cached(key: string, now = Date.now()): LookupResult | null {
  const hit = state.cache.get(key);
  if (!hit || now - hit.at > CACHE_MS) return null;
  return hit.result;
}
export function remember(key: string, result: LookupResult, now = Date.now()) {
  // Failures are not cached, so a retry can succeed.
  if (result.register.status === "unavailable" || result.places.status === "unavailable") return;
  state.cache.set(key, { at: now, result });
  if (state.cache.size > 2000) for (const [k, v] of state.cache) if (now - v.at > CACHE_MS || state.cache.size > 1500) state.cache.delete(k);
}

export function resetLookupState() {
  state.users.clear();
  state.cache.clear();
  state.day = { n: 0, resetAt: 0 };
  state.nextNominatim = 0;
}
