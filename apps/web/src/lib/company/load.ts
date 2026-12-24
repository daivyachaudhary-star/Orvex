import "server-only";
import { isDemoMode } from "../supabase/config";
import { createSupabaseServer } from "../supabase/server";
import { getStore } from "../store";
import { oldEnough } from "./ask";
import { sampleCompany } from "./sample";
import { LIST_LIMIT, type Company, type CompanyData, type CompanyOverview, type MoneyEntry, type Review } from "./types";


function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** The companies the signed-in user may open. Empty for everyone else: row-level security decides. */
export async function myCompanies(): Promise<Company[]> {
  if (isDemoMode()) return sampleCompany().all;
  const sb = await createSupabaseServer();
  return (check(await sb.from("company").select("id, name, currency").order("created_at")) ?? []) as Company[];
}

/** Null when the user is not a member of any company, or not of the one asked for. */
export async function loadCompany(id?: string): Promise<CompanyData | null> {
  if (isDemoMode()) return sampleCompany();
  const all = await myCompanies();
  const company = id ? all.find((c) => c.id === id) : all[0];
  if (!company) return null;
  const sb = await createSupabaseServer();
  const [overview, money, reviews] = await Promise.all([
    sb.rpc("company_overview", { p_company: company.id }),
    sb.from("company_money").select("id, day, direction, amount, label").eq("company_id", company.id)
      .order("day", { ascending: false }).order("created_at", { ascending: false }).limit(LIST_LIMIT),
    sb.from("company_review").select("id, origin, author_name, rating, body, created_at").eq("company_id", company.id)
      .order("created_at", { ascending: false }).limit(LIST_LIMIT),
  ]);
  return {
    company,
    all,
    sample: false,
    overview: check(overview) as CompanyOverview,
    money: (check(money) ?? []).map((m): MoneyEntry => ({ id: m.id, day: m.day, direction: m.direction, amount: Number(m.amount), label: m.label })),
    reviews: (check(reviews) ?? []).map((r): Review => ({ id: r.id, origin: r.origin, authorName: r.author_name, rating: r.rating, body: r.body, createdOn: r.created_at.slice(0, 10) })),
  };
}

export type ReviewBox = { kind: "member" } | { kind: "form"; rating: number | null; body: string } | { kind: "hidden" };

/** What the profile page shows: the dashboard link for a member, the review form for every other user. */
export async function loadReviewBox(): Promise<ReviewBox> {
  if (isDemoMode()) return { kind: "form", rating: null, body: "" };
  try {
    if ((await myCompanies()).length > 0) return { kind: "member" };
    const sb = await createSupabaseServer();
    const row = check(await sb.from("company_review").select("rating, body").eq("origin", "app").maybeSingle());
    return { kind: "form", rating: row?.rating ?? null, body: row?.body ?? "" };
  } catch (e) {
    // The dashboard migration isn't applied yet: the profile page still works, without the box.
    console.error("[company] unavailable:", e instanceof Error ? e.message : e);
    return { kind: "hidden" };
  }
}

/** True when it makes sense to ask this user for a review now: set up, not new, no review yet, not a dashboard member. */
export async function shouldAskForReview(): Promise<boolean> {
  const biz = await getStore().getMyBusiness();
  if (biz?.status !== "active") return false;
  if (isDemoMode()) return true;
  const sb = await createSupabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user || !oldEnough(data.user.created_at, Date.now())) return false;
  const box = await loadReviewBox();
  return box.kind === "form" && box.rating === null;
}
