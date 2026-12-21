import "server-only";
import { missingCostColumn } from "./cost-column";
import { createSupabaseServer } from "../supabase/server";
import type { FactInput, StoredFact } from "../facts";
import type { Decision, NewDecision, Outcome } from "../decisions/types";
import type { Business, BusinessStatus, ChatSummary, Location, NewBusiness, Offering, SalesRow, Store } from "./types";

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
  registry: r.registry_code
    ? { code: r.registry_code, legalName: r.legal_name, legalAddress: r.legal_address ?? null, checkedOn: r.register_checked_on }
    : null,
});

const toLocation = (r: Row): Location => ({
  id: r.id,
  name: r.name,
  city: r.city ?? undefined,
  country: r.country,
  address: r.address ?? null,
  lat: r.lat ?? null,
  lon: r.lon ?? null,
  foundVia: r.found_via ?? null,
  foundRef: r.found_ref ?? null,
  foundOn: r.found_on ?? null,
  isPrimary: Boolean(r.is_primary),
});

const toOffering = (r: Row): Offering => ({
  id: r.id,
  name: r.name,
  category: r.category ?? null,
  unitPrice: r.unit_price == null ? null : Number(r.unit_price),
  unitCost: r.unit_cost == null ? null : Number(r.unit_cost),
  madeAhead: r.made_ahead,
  position: r.position,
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

const toChat = (r: Row): ChatSummary => ({ id: r.id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at });
const CHAT_COLS = "id, title, created_at, updated_at";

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
  async setRegistry(id, r) {
    const sb = await createSupabaseServer();
    check(
      await sb
        .from("business")
        .update({ registry_code: r.code, legal_name: r.legalName, legal_address: r.legalAddress, register_checked_on: r.checkedOn })
        .eq("id", id),
    );
  },
  async setBusinessStatus(id: string, status: BusinessStatus) {
    const sb = await createSupabaseServer();
    check(await sb.from("business").update({ status }).eq("id", id));
  },
  async addLocation(businessId, loc) {
    const sb = await createSupabaseServer();
    const found = loc.foundVia
      ? { address: loc.address ?? null, lat: loc.lat ?? null, lon: loc.lon ?? null, found_via: loc.foundVia, found_ref: loc.foundRef ?? null, found_on: loc.foundOn ?? null }
      : loc.address ? { address: loc.address } : {};
    check(
      await sb.from("location").insert({
        business_id: businessId, name: loc.name, city: loc.city ?? null, country: loc.country,
        ...found, ...(loc.isPrimary ? { is_primary: true } : {}),
      }),
    );
  },
  async locations(businessId: string): Promise<Location[]> {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("location").select("*").eq("business_id", businessId).order("is_primary", { ascending: false }).order("created_at"),
    );
    return (rows ?? []).map(toLocation);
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
    const current = await this.offerings(businessId);
    let next = current.length;
    const hadCost = new Set(current.filter((o) => o.unitCost != null).map((o) => o.id));
    for (const it of items) {
      // unit_cost is sent only when there is one to save or to clear, so saving a menu keeps working
      // before migration 20261221130000_offering_unit_cost.sql has been applied.
      const cost = it.unitCost != null || (it.id && hadCost.has(it.id)) ? { unit_cost: it.unitCost ?? null } : {};
      const row = { name: it.name.trim(), category: it.category, unit_price: it.unitPrice, made_ahead: it.madeAhead, ...cost };
      const write = (r: Record<string, unknown>) =>
        it.id
          ? sb.from("offering").update({ ...r, ...(it.position != null ? { position: it.position } : {}) }).eq("id", it.id).eq("business_id", businessId)
          : sb.from("offering").insert({ ...r, business_id: businessId, position: it.position ?? next });
      let res = await write(row);
      // Before the migration the column doesn't exist: save everything else and drop the cost.
      if (res.error && "unit_cost" in row && missingCostColumn(res.error)) {
        const { unit_cost: _dropped, ...rest } = row;
        res = await write(rest);
      }
      check(res);
      if (!it.id && it.position == null) next++;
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
  async deleteAllSales(businessId) {
    const sb = await createSupabaseServer();
    // Taps first: if they can't go (no delete grant before migration 20261221140000_sales_delete_all.sql), the totals still do,
    // and the caller says the tap log was kept.
    const taps = await sb.from("sale_event").delete({ count: "exact" }).eq("business_id", businessId);
    if (taps.error && !["42501", "PGRST301"].includes(taps.error.code ?? "")) check(taps);
    const rows = await sb.from("daily_sales").delete({ count: "exact" }).eq("business_id", businessId);
    check(rows);
    return { rows: rows.count ?? 0, taps: taps.error ? null : (taps.count ?? 0) };
  },
  async recordSale(_businessId, offeringId, qty) {
    const sb = await createSupabaseServer();
    return check(await sb.rpc("record_sale", { p_offering: offeringId, p_qty: qty })) as number;
  },
  async dayActuals(businessId, from, to) {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("day_actual").select("day, revenue_gross, customers, staff, source").eq("business_id", businessId).gte("day", from).lte("day", to).order("day"),
    );
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    return (rows ?? []).map((r: Row) => ({ day: r.day, revenueGross: num(r.revenue_gross), customers: num(r.customers), staff: num(r.staff), source: r.source }));
  },
  async upsertDayActual(businessId, row) {
    const sb = await createSupabaseServer();
    check(
      await sb.from("day_actual").upsert(
        { business_id: businessId, day: row.day, revenue_gross: row.revenueGross, customers: row.customers, staff: row.staff, source: "user_provided", recorded_at: new Date().toISOString() },
        { onConflict: "business_id,day" },
      ),
    );
  },
  async deleteDayActual(businessId, day) {
    const sb = await createSupabaseServer();
    check(await sb.from("day_actual").delete().eq("business_id", businessId).eq("day", day));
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
  async listChats(businessId) {
    const sb = await createSupabaseServer();
    const rows = check(await sb.from("chronos_chat").select(CHAT_COLS).eq("business_id", businessId).order("updated_at", { ascending: false }).limit(100));
    return (rows ?? []).map(toChat);
  },
  async getChat(businessId, id) {
    const sb = await createSupabaseServer();
    const chats = check(await sb.from("chronos_chat").select(CHAT_COLS).eq("business_id", businessId).eq("id", id).limit(1));
    if (!chats?.[0]) return null;
    const msgs = check(await sb.from("chronos_message").select("id, role, body, created_at").eq("chat_id", id).order("created_at", { ascending: true }).limit(500));
    return { chat: toChat(chats[0]), messages: (msgs ?? []).map((m: Row) => ({ id: m.id, role: m.role, body: m.body, createdAt: m.created_at })) };
  },
  async createChat(businessId, title) {
    const sb = await createSupabaseServer();
    return toChat(check(await sb.from("chronos_chat").insert({ business_id: businessId, title }).select(CHAT_COLS).single()) as Row);
  },
  async addChatMessages(chatId, messages) {
    const sb = await createSupabaseServer();
    const ids: string[] = [];
    // One insert per message, so created_at keeps their order.
    for (const m of messages) ids.push((check(await sb.from("chronos_message").insert({ chat_id: chatId, role: m.role, body: m.body }).select("id").single()) as Row).id);
    check(await sb.from("chronos_chat").update({ updated_at: new Date().toISOString() }).eq("id", chatId));
    return ids;
  },
  async updateChatMessage(chatId, messageId, body) {
    const sb = await createSupabaseServer();
    check(await sb.from("chronos_message").update({ body }).eq("chat_id", chatId).eq("id", messageId));
  },
  async deleteChat(businessId, id) {
    const sb = await createSupabaseServer();
    check(await sb.from("chronos_chat").delete().eq("business_id", businessId).eq("id", id));
  },
  async addActivity(businessId, e) {
    const sb = await createSupabaseServer();
    check(await sb.from("activity_event").insert({ business_id: businessId, kind: e.detail.kind, actor: e.actor ?? "owner", source: e.source, detail: e.detail }));
  },
  async listActivity(businessId, limit) {
    const sb = await createSupabaseServer();
    const rows = check(
      await sb.from("activity_event").select("id, kind, actor, source, detail, created_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(Math.min(500, Math.max(1, limit))),
    );
    return (rows ?? []).map((r: Row) => ({ id: r.id, kind: r.kind, actor: r.actor, source: r.source, detail: r.detail, createdAt: r.created_at }));
  },
};

