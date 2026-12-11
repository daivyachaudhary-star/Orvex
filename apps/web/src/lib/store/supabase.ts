import "server-only";
import { createSupabaseServer } from "../supabase/server";
import type { FactInput, StoredFact } from "../facts";
import type { Decision, NewDecision, Outcome } from "../decisions/types";
import type { Business, BusinessStatus, NewBusiness, Store } from "./types";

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

const toDecision = (r: Row): Decision => ({
  id: r.id,
  title: r.title,
  description: r.description,
  status: r.status,
  decidedOn: r.decided_on,
  kind: r.kind,
  startsOn: r.starts_on,
  checkInOn: r.check_in_on,
  scenario: r.scenario,
  prediction: r.prediction,
  assumptions: r.assumptions,
  engine: r.engine,
  factsUsed: r.facts_used,
  outcome: r.outcome,
  outcomeRecordedAt: r.outcome_recorded_at,
  createdAt: r.created_at,
});

const DECISION_COLS = "*";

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
  async createDecision(businessId: string, d: NewDecision) {
    const sb = await createSupabaseServer();
    const row = check(
      await sb
        .from("decision")
        .insert({
          business_id: businessId,
          title: d.title,
          description: d.description,
          status: d.status,
          decided_on: d.decidedOn,
          kind: d.kind,
          starts_on: d.startsOn,
          check_in_on: d.checkInOn,
          scenario: d.scenario,
          prediction: d.prediction,
          assumptions: d.assumptions,
          engine: d.engine,
          facts_used: d.factsUsed,
        })
        .select(DECISION_COLS)
        .single(),
    );
    return toDecision(row);
  },
  async listDecisions(businessId: string) {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("decision").select(DECISION_COLS).eq("business_id", businessId).not("prediction", "is", null).order("created_at", { ascending: false }),
    );
    return (rows ?? []).map(toDecision);
  },
  async getDecision(businessId: string, id: string) {
    const sb = await createSupabaseServer();
    const rows = check(await sb.from("decision").select(DECISION_COLS).eq("business_id", businessId).eq("id", id).not("prediction", "is", null).limit(1));
    return rows?.[0] ? toDecision(rows[0]) : null;
  },
  async recordOutcome(businessId: string, id: string, outcome: Omit<Outcome, "factIds">, facts: FactInput[]) {
    const sb = await createSupabaseServer();
    const factIds: string[] = [];
    for (const f of facts) {
      const row = check(
        await sb.rpc("record_fact", {
          p_business: businessId,
          p_key: f.key,
          p_value: f.value,
          p_unit: f.unit,
          p_source: f.source,
          p_basis: f.basis ?? null,
          p_as_of: f.asOf ?? null,
        }),
      ) as Row;
      factIds.push(row.id);
    }
    check(
      await sb
        .from("decision")
        .update({ outcome: { ...outcome, factIds }, outcome_recorded_at: new Date().toISOString() })
        .eq("business_id", businessId)
        .eq("id", id),
    );
  },
};
