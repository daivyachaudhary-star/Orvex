"use server";
import { revalidatePath } from "next/cache";
import { isDemoMode } from "@/lib/supabase/config";
import { createSupabaseServer } from "@/lib/supabase/server";
import { shouldAskForReview } from "@/lib/company/load";
import { parseMoney, parseReview } from "@/lib/company/input";

export type CompanyResult = { ok: true } | { ok: false; error: "invalid" | "failed" | "sample" };

/** Runs one write. Who may do it is decided by row-level security, not here. */
async function write(what: string, run: (sb: Awaited<ReturnType<typeof createSupabaseServer>>) => PromiseLike<{ error: { message: string } | null; data?: unknown }>): Promise<CompanyResult> {
  if (isDemoMode()) return { ok: false, error: "sample" };
  const { error } = await run(await createSupabaseServer());
  if (error) {
    console.error(`[company] ${what} failed:`, error.message);
    return { ok: false, error: "failed" };
  }
  revalidatePath("/company");
  return { ok: true };
}

export async function addMoneyAction(companyId: string, form: FormData): Promise<CompanyResult> {
  // One day of slack, because the server's date can be behind the member's.
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const m = parseMoney(Object.fromEntries(form), tomorrow);
  if (!m) return { ok: false, error: "invalid" };
  return write("add money", (sb) => sb.from("company_money").insert({ company_id: companyId, ...m }));
}

export async function deleteMoneyAction(id: string): Promise<CompanyResult> {
  return write("delete money", (sb) => sb.from("company_money").delete().eq("id", id));
}

export async function addReviewAction(companyId: string, form: FormData): Promise<CompanyResult> {
  const r = parseReview(Object.fromEntries(form));
  if (!r) return { ok: false, error: "invalid" };
  return write("add review", (sb) =>
    sb.from("company_review").insert({ company_id: companyId, origin: "manual", rating: r.rating, body: r.body, author_name: r.name }));
}

export async function deleteReviewAction(id: string): Promise<CompanyResult> {
  return write("delete review", (sb) => sb.from("company_review").delete().eq("id", id));
}

/** A user's own review of the app, from their profile page. */
export async function submitReviewAction(form: FormData): Promise<CompanyResult> {
  const r = parseReview(Object.fromEntries(form));
  if (!r) return { ok: false, error: "invalid" };
  return write("submit review", (sb) => sb.rpc("submit_app_review", { p_rating: r.rating, p_body: r.body }));
}

/** Asked by the review card once its 4 days are up. Any problem means "don't ask": it must never break a page. */
export async function shouldAskForReviewAction(): Promise<boolean> {
  try {
    return await shouldAskForReview();
  } catch (e) {
    console.error("[company] review ask check failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
