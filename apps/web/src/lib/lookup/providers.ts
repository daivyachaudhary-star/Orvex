/**
 * The three free-or-optional sources. Each takes `fetch` as a parameter so tests never touch the network.
 *
 * - Estonian business register: the public autocomplete service (no contract, CC BY 4.0).
 *   https://avaandmed.ariregister.rik.ee/en/node/31
 * - OpenStreetMap via Nominatim: max 1 request per second, an identifying User-Agent, results cached,
 *   no search-as-you-type. https://operations.osmfoundation.org/policies/nominatim/
 * - Google Places (New) Text Search: only when GOOGLE_PLACES_API_KEY is set.
 */
import { parseGooglePeriods, parseOsmOpeningHours, type GooglePeriod } from "./opening-hours";
import type { PlaceMatch, RegisterMatch } from "./types";

export type Fetcher = typeof fetch;
export const TIMEOUT_MS = 6000;

const norm = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const mentionsTown = (text: string | null | undefined, town: string) => {
  const t = norm(town);
  return Boolean(text && t && ` ${norm(text)} `.includes(` ${t} `));
};

/** Generic words that are often in a café's name but not in the company's legal name. */
const GENERIC = /(?<![\p{L}\p{N}])(kohvik|kohvikud|cafe|café|caffe|coffee|kafe|kafee|restoran|restaurant|bistroo|bistro|baar|bar|pubi|pub|pagarikoda|bakery|kondiitriäri|кафе|кофейня|ресторан|бар|ou|oü|as|mtü|fie)(?![\p{L}\p{N}])/giu;

async function getJson(fetcher: Fetcher, url: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------- business register

export const REGISTER_URL = "https://ariregister.rik.ee/est/api/autocomplete";
/** Deleted companies (K) are left out; the rest are shown with their status. */
const LIVE_STATUS = new Set(["R", "L", "N"]);

type RawCompany = { reg_code?: unknown; name?: unknown; status?: unknown; legal_address?: unknown; zip_code?: unknown };

export function readRegister(json: unknown, town: string): RegisterMatch[] {
  const list = Array.isArray(json) ? json : Array.isArray((json as { data?: unknown })?.data) ? (json as { data: unknown[] }).data : [];
  const out: RegisterMatch[] = [];
  for (const c of list as RawCompany[]) {
    const regCode = String(c?.reg_code ?? "").trim();
    const legalName = typeof c?.name === "string" ? c.name.trim() : "";
    const status = typeof c?.status === "string" ? c.status.trim().toUpperCase() : "";
    if (!/^\d{8}$/.test(regCode) || !legalName || (status && !LIVE_STATUS.has(status))) continue;
    const address = typeof c.legal_address === "string" && c.legal_address.trim() ? c.legal_address.trim() : null;
    const zip = typeof c.zip_code === "string" || typeof c.zip_code === "number" ? String(c.zip_code).trim() : "";
    const legalAddress = address && zip && !address.includes(zip) ? `${address}, ${zip}` : address;
    out.push({ regCode, legalName, status: status || "R", legalAddress, inTown: mentionsTown(legalAddress, town) });
  }
  return out;
}

export async function searchRegister(fetcher: Fetcher, name: string, town: string, baseUrl = REGISTER_URL): Promise<RegisterMatch[]> {
  const queries = [name.trim()];
  const core = name.replace(GENERIC, " ").replace(/\s+/g, " ").trim();
  if (core.length >= 2 && norm(core) !== norm(name)) queries.push(core);
  const seen = new Map<string, RegisterMatch>();
  for (const q of queries) {
    const json = await getJson(fetcher, `${baseUrl}?q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    for (const m of readRegister(json, town)) if (!seen.has(m.regCode)) seen.set(m.regCode, m);
    if (seen.size >= 3) break;
  }
  // Companies whose legal address is in the owner's town first; otherwise the register's own order.
  return [...seen.values()].sort((a, b) => Number(b.inTown) - Number(a.inTown)).slice(0, 6);
}

// ---------------------------------------------------------------- OpenStreetMap (Nominatim)

/** Map features that can be a business. Roads, towns and the like are left out. */
const BUSINESS_CATEGORIES = new Set(["amenity", "shop", "tourism", "leisure", "craft", "office", "club"]);

type RawNominatim = {
  osm_type?: string; osm_id?: number | string; lat?: string; lon?: string; category?: string; class?: string; type?: string;
  name?: string; display_name?: string; address?: Record<string, string>; extratags?: Record<string, string> | null;
};

export function readNominatim(json: unknown, town: string): PlaceMatch[] {
  if (!Array.isArray(json)) return [];
  const out: PlaceMatch[] = [];
  for (const r of json as RawNominatim[]) {
    const category = r.category ?? r.class ?? "";
    if (!BUSINESS_CATEGORIES.has(category) || !r.osm_type || r.osm_id == null) continue;
    const name = (r.name || r.extratags?.name || "").trim();
    if (!name) continue;
    const a = r.address ?? {};
    const city = a.city || a.town || a.village || a.hamlet || a.municipality || null;
    const street = [a.road, a.house_number].filter(Boolean).join(" ");
    const address = [street, a.postcode, city].filter(Boolean).join(", ") || null;
    const raw = r.extratags?.opening_hours?.trim() || null;
    const parsed = parseOsmOpeningHours(raw);
    const lat = Number(r.lat), lon = Number(r.lon);
    out.push({
      provider: "osm",
      ref: `${r.osm_type}/${r.osm_id}`,
      name,
      address,
      city,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      openingHoursRaw: raw,
      hours: parsed?.hours ?? null,
      hoursApproximate: parsed?.approximate ?? false,
      kind: r.type ?? null,
      inTown: mentionsTown(city ?? r.display_name, town),
    });
  }
  return out;
}

export interface NominatimOptions {
  baseUrl: string;
  userAgent: string;
  referer?: string;
  lang: string;
  countryCode: string | null;
  /** Waits until another request to Nominatim is allowed (max 1 per second). */
  gate: () => Promise<void>;
}

export async function searchOsm(fetcher: Fetcher, name: string, town: string, o: NominatimOptions): Promise<PlaceMatch[]> {
  const headers: Record<string, string> = { "User-Agent": o.userAgent, Accept: "application/json" };
  if (o.referer) headers.Referer = o.referer;
  const ask = async (q: string, limit: number) => {
    const p = new URLSearchParams({ q, format: "jsonv2", addressdetails: "1", extratags: "1", limit: String(limit), "accept-language": o.lang });
    if (o.countryCode) p.set("countrycodes", o.countryCode.toLowerCase());
    await o.gate();
    return readNominatim(await getJson(fetcher, `${o.baseUrl.replace(/\/$/, "")}/search?${p}`, { headers }), town);
  };
  // In the owner's town first; then the whole country, to find other locations of the same business.
  const local = await ask(`${name}, ${town}`, 10);
  const wide = o.countryCode ? await ask(name, 15).catch(() => []) : [];
  const seen = new Map<string, PlaceMatch>();
  for (const m of [...local, ...wide]) if (!seen.has(m.ref)) seen.set(m.ref, m);
  return [...seen.values()];
}

// ---------------------------------------------------------------- Google Places (optional)

const GOOGLE_URL = "https://places.googleapis.com/v1/places:searchText";
const GOOGLE_FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.regularOpeningHours,places.primaryType,places.addressComponents";

type RawGooglePlace = {
  id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number };
  regularOpeningHours?: { periods?: GooglePeriod[]; weekdayDescriptions?: string[] }; primaryType?: string;
  addressComponents?: Array<{ longText?: string; types?: string[] }>;
};

export function readGoogle(json: unknown, town: string): PlaceMatch[] {
  const places = (json as { places?: RawGooglePlace[] })?.places;
  if (!Array.isArray(places)) return [];
  const out: PlaceMatch[] = [];
  for (const p of places) {
    const name = p.displayName?.text?.trim();
    if (!p.id || !name) continue;
    const city = p.addressComponents?.find((c) => c.types?.includes("locality") || c.types?.includes("postal_town"))?.longText ?? null;
    const parsed = parseGooglePeriods(p.regularOpeningHours?.periods);
    out.push({
      provider: "google",
      ref: p.id,
      name,
      address: p.formattedAddress ?? null,
      city,
      lat: p.location?.latitude ?? null,
      lon: p.location?.longitude ?? null,
      openingHoursRaw: p.regularOpeningHours?.weekdayDescriptions?.join("; ") ?? null,
      hours: parsed?.hours ?? null,
      hoursApproximate: parsed?.approximate ?? false,
      kind: p.primaryType ?? null,
      inTown: mentionsTown(city ?? p.formattedAddress, town),
    });
  }
  return out;
}

export async function searchGoogle(fetcher: Fetcher, apiKey: string, name: string, town: string, lang: string, countryCode: string | null): Promise<PlaceMatch[]> {
  const body: Record<string, unknown> = { textQuery: `${name}, ${town}`, languageCode: lang, maxResultCount: 10 };
  if (countryCode) body.regionCode = countryCode;
  const json = await getJson(fetcher, GOOGLE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": GOOGLE_FIELDS },
    body: JSON.stringify(body),
  });
  return readGoogle(json, town);
}
