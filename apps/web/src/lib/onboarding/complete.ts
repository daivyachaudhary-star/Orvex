import { findIndustry } from "./industries";
import { CafeAnswersSchema, REGION_DEFAULTS, buildCafeFacts } from "./cafe";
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
    await store.addLocation(biz.id, { name: a.businessName, ...(a.city ? { city: a.city } : {}), country: region.country });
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
