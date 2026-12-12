"use server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { REGION_DEFAULTS, REGIONS } from "@/lib/onboarding/cafe";
import { cacheKey, cached, lookupBusiness, nominatimGate, remember, takeLookup } from "@/lib/lookup/lookup";
import type { LookupResponse } from "@/lib/lookup/types";

const Query = z.object({
  name: z.string().trim().min(2).max(120),
  town: z.string().trim().min(1).max(80),
  region: z.enum(REGIONS),
  lang: z.enum(["et", "en", "ru"]),
});

/** Looks the business up. Reads only: nothing is saved here. */
export async function findBusiness(input: unknown): Promise<LookupResponse> {
  if (process.env.LOOKUP_DISABLED === "1") return { ok: false, error: "disabled" };
  const parsed = Query.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const user = await getStore().getUser();
  if (!user) return { ok: false, error: "signed_out" };

  const q = { name: parsed.data.name, town: parsed.data.town, country: REGION_DEFAULTS[parsed.data.region].country, lang: parsed.data.lang };
  const googleKey = process.env.GOOGLE_PLACES_API_KEY?.trim() || undefined;
  const key = cacheKey(q, Boolean(googleKey));
  const hit = cached(key);
  if (hit) return { ok: true, result: hit };
  if (!takeLookup(user.id)) return { ok: false, error: "rate_limited" };

  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim() || undefined;
  const result = await lookupBusiness(q, {
    fetcher: fetch,
    googleKey,
    nominatimUrl: process.env.NOMINATIM_URL?.trim() || "https://nominatim.openstreetmap.org",
    registerUrl: process.env.ARIREGISTER_AUTOCOMPLETE_URL?.trim() || undefined,
    // Identifies the app, as Nominatim's usage policy asks. No personal data in it.
    userAgent: `Orvex/0.1 (business lookup at sign-up${site ? `; ${site}` : ""})`,
    referer: site,
    gate: nominatimGate,
  });
  remember(key, result);
  return { ok: true, result };
}
