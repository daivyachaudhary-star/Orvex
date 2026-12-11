import type { Store } from "../store/types";
import { cafeFactsToEngineInput } from "../onboarding/cafe";
import { buildEditedFact } from "./editable";

export type UpdateResult = { ok: true } | { ok: false; error: "signed_out" | "no_business" | "invalid" | "failed" };

/**
 * Save the owner's own value for one profile number. Stored as a new version tagged "user_provided";
 * earlier versions stay in the store, so past simulations can still be explained.
 */
export async function updateProfileFact(store: Store, key: string, raw: unknown, today: string): Promise<UpdateResult> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  const built = buildEditedFact(key, raw, biz.currency, today);
  if (!built.ok) return { ok: false, error: "invalid" };
  try {
    // Refuse a value the simulations could not run on, before anything is saved.
    const current = (await store.currentFacts(biz.id)).filter((f) => f.key !== key);
    if (biz.economicModel === "capacity_service") cafeFactsToEngineInput(biz, [...current, built.fact]);
  } catch {
    return { ok: false, error: "invalid" };
  }
  try {
    await store.recordFacts(biz.id, [built.fact]);
    return { ok: true };
  } catch {
    return { ok: false, error: "failed" };
  }
}
