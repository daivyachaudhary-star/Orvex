import "server-only";
import { createSupabaseServer } from "../supabase/server";
import type { FactInput, StoredFact } from "../facts";
import type { Business, BusinessStatus, NewBusiness, Offering, SalesRow, Store } from "./types";

type Row = Record<string, any>;

const toBusiness = (r: Row): Business => ({
  id: r.id,
  name: r.name,
  industry: r.industry,
  economicModel: r.economic_model,
  country: r.country,
  currency: r.currency,
  timezone: r.timezone,
  status: r.status,
});

const toOffering = (r: Row): Offering => ({
  id: r.id,
  name: r.name,
  category: r.category ?? null,
  unitPrice: r.unit_price == null ? null : Number(r.unit_price),
  madeAhead: r.made_ahead,
  position: r.position,
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Supabase store. Row-level security in the migration decides what each user may see or change. */
export const supabaseStore: Store = {
  mode: "supabase",
  async getUser() {
    const sb = await createSupabaseServer();
    const { data } = await sb.auth.getUser();
    return data.user ? { id: data.user.id, ...(data.user.email ? { email: data.user.email } : {}) } : null;
  },
  async getMyBusiness() {
    const sb = await createSupabaseServer();
    const rows = check(await sb.from("business").select("*").order("created_at", { ascending: false }).limit(1));
    return rows?.[0] ? toBusiness(rows[0]) : null;
  },
  async createBusiness(b: NewBusiness) {
    const sb = await createSupabaseServer();
    const row = check(
      await sb
        .from("business")
        .insert({
          name: b.name,
          industry: b.industry,
          economic_model: b.economicModel,
          country: b.country,
          currency: b.currency,
          timezone: b.timezone,
          status: b.status,
        })
        .select("*")
        .single(),
    );
    return toBusiness(row);
  },
  async setBusinessStatus(id: string, status: BusinessStatus) {
    const sb = await createSupabaseServer();
    check(await sb.from("business").update({ status }).eq("id", id));
  },
  async addLocation(businessId, loc) {
    const sb = await createSupabaseServer();
    check(await sb.from("location").insert({ business_id: businessId, name: loc.name, city: loc.city ?? null, country: loc.country }));
  },
  async recordFacts(businessId: string, facts: FactInput[]) {
    const sb = await createSupabaseServer();
    check(await sb.rpc("record_facts", { p_business: businessId, p_facts: facts }));
  },
  async addGoals(businessId: string, kinds: string[]) {
    if (kinds.length === 0) return;
    const sb = await createSupabaseServer();
    check(await sb.from("goal").insert(kinds.map((kind) => ({ business_id: businessId, kind }))));
  },
  async currentFacts(businessId: string): Promise<StoredFact[]> {
    const sb = await createSupabaseServer();
    const rows = check(await sb.from("current_fact").select("*").eq("business_id", businessId).order("key"));
    return (rows ?? []).map((r: Row) => ({
      id: r.id,
      key: r.key,
      value: r.value,
      unit: r.unit,
      source: r.source,
      ...(r.basis ? { basis: r.basis } : {}),
      ...(r.as_of ? { asOf: r.as_of } : {}),
      version: r.version,
      recordedAt: r.recorded_at,
    }));
  },
  async goals(businessId: string) {
    const sb = await createSupabaseServer();
    const rows = check(await sb.from("goal").select("kind").eq("business_id", businessId).order("created_at"));
    return (rows ?? []).map((r: Row) => r.kind as string);
  },
  async offerings(businessId: string) {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("offering").select("*").eq("business_id", businessId).is("archived_at", null).order("position").order("name"),
    );
    return (rows ?? []).map(toOffering);
  },
  async saveOfferings(businessId, items) {
    const sb = await createSupabaseServer();
    let next = (await this.offerings(businessId)).length;
    for (const it of items) {
      const row = { name: it.name.trim(), category: it.category, unit_price: it.unitPrice, made_ahead: it.madeAhead };
      if (it.id) {
        check(await sb.from("offering").update({ ...row, ...(it.position != null ? { position: it.position } : {}) }).eq("id", it.id).eq("business_id", businessId));
      } else {
        check(await sb.from("offering").insert({ ...row, business_id: businessId, position: it.position ?? next++ }));
      }
    }
    return this.offerings(businessId);
  },
  async archiveOffering(businessId, offeringId) {
    const sb = await createSupabaseServer();
    check(await sb.from("offering").update({ archived_at: new Date().toISOString() }).eq("id", offeringId).eq("business_id", businessId));
  },
  async sales(businessId, from, to): Promise<SalesRow[]> {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("daily_sales").select("day, offering_id, sold, unsold, origin, source").eq("business_id", businessId).gte("day", from).lte("day", to).order("day"),
    );
    return (rows ?? []).map((r: Row) => ({ day: r.day, offeringId: r.offering_id, sold: r.sold, unsold: r.unsold, origin: r.origin, source: r.source }));
  },
  async upsertSales(businessId, rows, origin) {
    if (rows.length === 0) return 0;
    const sb = await createSupabaseServer();
    check(
      await sb.from("daily_sales").upsert(
        rows.map((r) => ({ business_id: businessId, offering_id: r.offeringId, day: r.day, sold: r.sold, unsold: r.unsold, origin, source: "user_provided", recorded_at: new Date().toISOString() })),
        { onConflict: "offering_id,day" },
      ),
    );
    return rows.length;
  },
  async recordSale(_businessId, offeringId, qty) {
    const sb = await createSupabaseServer();
    return check(await sb.rpc("record_sale", { p_offering: offeringId, p_qty: qty })) as number;
  },
};
