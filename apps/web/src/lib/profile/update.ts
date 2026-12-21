import type { Store } from "../store/types";
import type { FactSource } from "../facts";
import { cafeFactsToEngineInput } from "../onboarding/cafe";
import { buildEditedFact } from "./editable";
import { logActivity } from "../activity/log";
import type { ActivityActor } from "../activity/types";

export type UpdateResult = { ok: true } | { ok: false; error: "signed_out" | "no_business" | "invalid" | "failed" };

/**
 * Save the owner's own value for one profile number. Stored as a new version tagged "user_provided";
 * earlier versions stay in the store, so past simulations can still be explained.
 */
export async function updateProfileFact(store: Store, key: string, raw: unknown, today: string, actor: ActivityActor = "owner"): Promise<UpdateResult> {
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  const built = buildEditedFact(key, raw, biz.currency, today);
  if (!built.ok) return { ok: false, error: "invalid" };
  let before: { value: unknown; source: FactSource } | null = null;
  try {
    // Refuse a value the simulations could not run on, before anything is saved.
    const all = await store.currentFacts(biz.id);
    const old = all.find((f) => f.key === key);
    before = old ? { value: old.value, source: old.source } : null;
    const current = all.filter((f) => f.key !== key);
    if (biz.economicModel === "capacity_service") cafeFactsToEngineInput(biz, [...current, built.fact]);
  } catch {
    return { ok: false, error: "invalid" };
  }
  try {
    await store.recordFacts(biz.id, [built.fact]);
  } catch {
    return { ok: false, error: "failed" };
  }
  await logActivity(store, biz.id, {
    actor,
    source: "user_provided",
    detail: { kind: "fact_edited", key, from: before?.value ?? null, to: built.fact.value, fromSource: before?.source ?? null },
  });
  return { ok: true };
}
