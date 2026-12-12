import { findIndustry } from "./industries";
import { CafeAnswersSchema, REGION_DEFAULTS, buildCafeFacts, type CafeAnswers } from "./cafe";
import type { Store } from "../store/types";

export type ActionResult = { ok: true } | { ok: false; error: "invalid" | "signed_out" | "failed"; detail?: string };

/** Save a finished café onboarding. Pure apart from the store, so tests can run it against the demo store. */
export async function completeCafeOnboarding(store: Store, raw: unknown, today: string): Promise<ActionResult> {
  const parsed = CafeAnswersSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid", detail: parsed.error.issues.map((i) => i.path.join(".")).join(", ") };
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const a = parsed.data;
  const region = REGION_DEFAULTS[a.region];
  const industry = findIndustry("cafe_restaurant")!;
  try {
    const biz = await store.createBusiness({
      name: a.businessName,
      industry: industry.id,
      economicModel: industry.economicModel,
      country: region.country,
      currency: region.currency,
      timezone: region.timezone,
      status: "onboarding",
    });
    await saveFound(store, biz.id, a, region.country);
    await store.recordFacts(biz.id, buildCafeFacts(a, today));
    await store.addGoals(biz.id, a.goals);
    if (a.menu?.length) {
      const seen = new Set<string>();
      const unique = a.menu.filter((m) => { const k = m.name.trim().toLowerCase(); return !seen.has(k) && seen.add(k); });
      await store.saveOfferings(biz.id, unique.map(({ id: _id, ...m }) => m));
    }
    // Only now is the profile complete. A failure above leaves it as "onboarding", never half "active".
    await store.setBusinessStatus(biz.id, "active");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "failed", detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Register interest for an industry we don't support yet. */
export async function joinWaitlist(store: Store, industryId: string, name: string): Promise<ActionResult> {
  const industry = findIndustry(industryId);
  const trimmed = name.trim();
  if (!industry || industry.available || trimmed.length === 0 || trimmed.length > 120) return { ok: false, error: "invalid" };
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  try {
    await store.createBusiness({
      name: trimmed,
      industry: industry.id,
      economicModel: industry.economicModel,
      country: null,
      currency: "EUR",
      timezone: null,
      status: "waitlist",
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "failed", detail: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Saves what the owner confirmed on "Is this you?": the register entry on the business, the first picked
 * place as the main location, the rest as extra locations. Without picks, one location from the typed town.
 * If the database is older than the lookup migration, the business is still saved, without the found details.
 */
async function saveFound(store: Store, businessId: string, a: CafeAnswers, country: string | null) {
  const f = a.found;
  if (f?.register) {
    try {
      await store.setRegistry(businessId, { code: f.register.regCode, legalName: f.register.legalName, legalAddress: f.register.legalAddress, checkedOn: f.on });
    } catch (e) {
      console.error("onboarding: register details not saved:", e instanceof Error ? e.message : e);
    }
  }
  const places = f?.places ?? [];
  if (places.length === 0) {
    await store.addLocation(businessId, { name: a.businessName, city: a.city, country });
    return;
  }
  try {
    for (const [i, p] of places.entries()) {
      await store.addLocation(businessId, {
        name: p.name, city: p.city ?? (i === 0 ? a.city : undefined), country,
        // Google's terms don't allow keeping its address or position: only the place id (and the name the owner confirmed).
        ...(p.provider === "google" ? {} : { address: p.address, lat: p.lat, lon: p.lon }),
        foundVia: p.provider, foundRef: p.ref, foundOn: f!.on, isPrimary: i === 0,
      });
    }
  } catch (e) {
    console.error("onboarding: found locations not saved:", e instanceof Error ? e.message : e);
    if ((await store.locations(businessId).catch(() => [])).length === 0)
      await store.addLocation(businessId, { name: a.businessName, city: a.city, country });
  }
}
