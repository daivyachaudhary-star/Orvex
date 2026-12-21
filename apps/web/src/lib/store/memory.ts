import type { FactInput, StoredFact } from "../facts";
import { todayIn } from "../sales/day";
import type { Decision, NewDecision, Outcome } from "../decisions/types";
import type { ActivityEvent } from "../activity/types";
import type { AppUser, Business, BusinessStatus, ChatSummary, DayActual, Location, LocationInput, NewBusiness, Offering, SalesRow, StoredChatMessage, Store } from "./types";

/** Demo mode: one pretend user, data held in server memory. Mirrors the database's versioning rules. */
interface MemoryDb {
  businesses: Business[];
  facts: Array<StoredFact & { businessId: string; supersededAt: string | null }>;
  goals: Array<{ businessId: string; kind: string }>;
  locations: Array<LocationInput & { businessId: string; id?: string }>;
  offerings?: Array<Offering & { businessId: string; archived: boolean }>;
  sales?: Array<SalesRow & { businessId: string }>;
  saleEvents?: Array<{ businessId: string; offeringId: string; at: string; day: string; qty: number }>;
  decisions: Array<Decision & { businessId: string }>;
  chats?: Array<ChatSummary & { businessId: string; messages: StoredChatMessage[] }>;
  activity?: Array<ActivityEvent & { businessId: string }>;
  dayActuals?: Array<DayActual & { businessId: string }>;
}

const g = globalThis as unknown as { __orvexDemoDb?: MemoryDb };
const db = (g.__orvexDemoDb ??= { businesses: [], facts: [], goals: [], locations: [], decisions: [] });
db.decisions ??= [];
// Older demo databases (kept across hot reloads) may lack the newer lists.
const offerings = (db.offerings ??= []);
const salesRows = (db.sales ??= []);
const saleEvents = (db.saleEvents ??= []);
const chats = (db.chats ??= []);
const activity = (db.activity ??= []);
const dayActualRows = (db.dayActuals ??= []);
const copy = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const nameKey = (n: string) => n.trim().toLowerCase();

const DEMO_USER: AppUser = { id: "demo-user", email: "demo@example.com" };
let seq = 0;
const id = () => `demo-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function resetMemoryStore() {
  db.businesses.length = 0;
  db.facts.length = 0;
  db.goals.length = 0;
  db.locations.length = 0;
  offerings.length = 0;
  salesRows.length = 0;
  saleEvents.length = 0;
  db.decisions.length = 0;
  chats.length = 0;
  activity.length = 0;
  dayActualRows.length = 0;
}

export const memoryStore: Store = {
  mode: "demo",
  async getUser() {
    return DEMO_USER;
  },
  async getMyBusiness() {
    return db.businesses.at(-1) ?? null;
  },
  async createBusiness(b: NewBusiness) {
    const created = { ...b, id: id() };
    db.businesses.push(created);
    return created;
  },
  async setRegistry(businessId, r) {
    if (!/^\d{8}$/.test(r.code)) throw new Error("registry code must be 8 digits");
    const b = db.businesses.find((x) => x.id === businessId);
    if (b) b.registry = r;
  },
  async setBusinessStatus(businessId: string, status: BusinessStatus) {
    const b = db.businesses.find((x) => x.id === businessId);
    if (b) b.status = status;
  },
  async addLocation(businessId, loc) {
    if (loc.isPrimary && db.locations.some((l) => l.businessId === businessId && l.isPrimary)) throw new Error("business already has a main location");
    if ((loc.foundVia == null) !== (loc.foundRef == null)) throw new Error("a found location needs both found_via and found_ref");
    db.locations.push({ businessId, id: id(), ...loc });
  },
  async locations(businessId: string): Promise<Location[]> {
    const mine = db.locations.filter((l) => l.businessId === businessId);
    return [...mine.filter((l) => l.isPrimary), ...mine.filter((l) => !l.isPrimary)].map(({ businessId: _b, id: lid, ...l }) => ({ ...l, id: lid ?? "" }));
  },
  async recordFacts(businessId: string, facts: FactInput[]) {
    const now = new Date().toISOString();
    for (const f of facts) {
      if (f.source === "default" && !f.basis) throw new Error(`default fact ${f.key} needs a basis`);
      const same = db.facts.filter((x) => x.businessId === businessId && x.key === f.key);
      same.forEach((x) => (x.supersededAt ??= now));
      db.facts.push({ ...f, id: id(), businessId, version: same.length + 1, recordedAt: now, supersededAt: null });
    }
  },
  async addGoals(businessId: string, kinds: string[]) {
    kinds.forEach((kind) => db.goals.push({ businessId, kind }));
  },
  async currentFacts(businessId: string) {
    return db.facts
      .filter((x) => x.businessId === businessId && x.supersededAt === null)
      .map(({ businessId: _b, supersededAt: _s, ...f }) => f);
  },
  async dayActuals(businessId, from, to) {
    return copy(dayActualRows.filter((r) => r.businessId === businessId && r.day >= from && r.day <= to).sort((a, b) => (a.day < b.day ? -1 : 1)).map(({ businessId: _b, ...r }) => r));
  },
  async upsertDayActual(businessId, row) {
    const i = dayActualRows.findIndex((r) => r.businessId === businessId && r.day === row.day);
    const next = { ...row, businessId, source: "user_provided" as const };
    if (i >= 0) dayActualRows[i] = next;
    else dayActualRows.push(next);
  },
  async deleteDayActual(businessId, day) {
    const i = dayActualRows.findIndex((r) => r.businessId === businessId && r.day === day);
    if (i >= 0) dayActualRows.splice(i, 1);
  },
  async createDecision(businessId: string, d: NewDecision) {
    if (d.checkInOn <= d.startsOn) throw new Error("check-in must be after the start");
    const created: Decision = structuredClone({ ...d, id: id(), outcome: null, outcomeRecordedAt: null, createdAt: new Date().toISOString() });
    db.decisions.push({ ...created, businessId });
    return structuredClone(created);
  },
  async listDecisions(businessId: string) {
    return db.decisions
      .filter((x) => x.businessId === businessId)
      .map(({ businessId: _b, ...d }) => structuredClone(d))
      .reverse();
  },
  async getDecision(businessId: string, decisionId: string) {
    const d = db.decisions.find((x) => x.businessId === businessId && x.id === decisionId);
    if (!d) return null;
    const { businessId: _b, ...rest } = d;
    return structuredClone(rest);
  },
  async recordOutcome(businessId: string, decisionId: string, outcome: Omit<Outcome, "factIds">, facts: FactInput[]) {
    const d = db.decisions.find((x) => x.businessId === businessId && x.id === decisionId);
    if (!d) throw new Error("decision not found");
    await memoryStore.recordFacts(businessId, facts);
    const keys = new Set(facts.map((f) => f.key));
    const factIds = db.facts.filter((x) => x.businessId === businessId && x.supersededAt === null && keys.has(x.key)).map((x) => x.id);
    d.outcome = structuredClone({ ...outcome, factIds });
    d.outcomeRecordedAt = new Date().toISOString();
  },
  async goals(businessId: string) {
    return db.goals.filter((x) => x.businessId === businessId).map((x) => x.kind);
  },
  async offerings(businessId) {
    return offerings
      .filter((o) => o.businessId === businessId && !o.archived)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map(({ businessId: _b, archived: _a, ...o }) => o);
  },
  async saveOfferings(businessId, items) {
    const live = () => offerings.filter((o) => o.businessId === businessId && !o.archived);
    for (const it of items) {
      const name = it.name.trim();
      if (!name) throw new Error("offering name is empty");
      if (it.unitPrice != null && it.unitPrice < 0) throw new Error("price must be 0 or more");
      const clash = live().find((o) => nameKey(o.name) === nameKey(name) && o.id !== it.id);
      if (clash) throw new Error(`duplicate offering name: ${name}`);
      if (it.id) {
        const o = live().find((x) => x.id === it.id);
        if (!o) throw new Error("offering not found");
        Object.assign(o, { name, category: it.category, unitPrice: it.unitPrice, unitCost: it.unitCost ?? null, madeAhead: it.madeAhead, position: it.position ?? o.position });
      } else {
        const position = it.position ?? live().length;
        offerings.push({ id: id(), businessId, archived: false, name, category: it.category, unitPrice: it.unitPrice, unitCost: it.unitCost ?? null, madeAhead: it.madeAhead, position });
      }
    }
    return this.offerings(businessId);
  },
  async archiveOffering(businessId, offeringId) {
    const o = offerings.find((x) => x.businessId === businessId && x.id === offeringId);
    if (o) o.archived = true;
  },
  async sales(businessId, from, to) {
    return salesRows
      .filter((r) => r.businessId === businessId && r.day >= from && r.day <= to)
      .map(({ businessId: _b, ...r }) => r);
  },
  async upsertSales(businessId, rows, origin) {
    for (const r of rows) {
      if (!offerings.some((o) => o.businessId === businessId && o.id === r.offeringId)) throw new Error("unknown product");
      if (!Number.isInteger(r.sold) || r.sold < 0 || (r.unsold !== null && (!Number.isInteger(r.unsold) || r.unsold < 0))) throw new Error("counts must be whole numbers, 0 or more");
      const i = salesRows.findIndex((x) => x.offeringId === r.offeringId && x.day === r.day);
      const row = { ...r, businessId, origin, source: "user_provided" as const };
      if (i >= 0) salesRows[i] = row;
      else salesRows.push(row);
    }
    return rows.length;
  },
  async deleteAllSales(businessId) {
    const keep = <T extends { businessId: string }>(list: T[]) => {
      const before = list.length;
      const kept = list.filter((x) => x.businessId !== businessId);
      list.length = 0;
      list.push(...kept);
      return before - kept.length;
    };
    return { rows: keep(salesRows), taps: keep(saleEvents) };
  },
  async recordSale(businessId, offeringId, qty) {
    const o = offerings.find((x) => x.businessId === businessId && x.id === offeringId && !x.archived);
    if (!o) throw new Error("unknown product");
    if (!Number.isInteger(qty) || qty === 0 || Math.abs(qty) > 1000) throw new Error("bad quantity");
    const biz = db.businesses.find((b) => b.id === businessId);
    const now = new Date();
    const day = todayIn(biz?.timezone, now);
    saleEvents.push({ businessId, offeringId, at: now.toISOString(), day, qty });
    const row = salesRows.find((x) => x.offeringId === offeringId && x.day === day);
    if (row) {
      row.sold = Math.max(0, row.sold + qty);
      row.origin = "manual";
      row.source = "user_provided";
      return row.sold;
    }
    salesRows.push({ businessId, offeringId, day, sold: Math.max(0, qty), unsold: null, origin: "manual", source: "user_provided" });
    return Math.max(0, qty);
  },
  async listChats(businessId) {
    return chats
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ id, title, createdAt, updatedAt }) => ({ id, title, createdAt, updatedAt }));
  },
  async getChat(businessId, chatId) {
    const c = chats.find((x) => x.businessId === businessId && x.id === chatId);
    return c ? { chat: { id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt }, messages: copy(c.messages) } : null;
  },
  async createChat(businessId, title) {
    if (!title.trim() || title.length > 120) throw new Error("bad title");
    const now = new Date().toISOString();
    const c = { id: id(), businessId, title, createdAt: now, updatedAt: now, messages: [] };
    chats.push(c);
    return { id: c.id, title, createdAt: now, updatedAt: now };
  },
  async addChatMessages(chatId, messages) {
    const c = chats.find((x) => x.id === chatId);
    if (!c) throw new Error("unknown conversation");
    const ids = messages.map((m) => {
      const msg = { id: id(), role: m.role, body: copy(m.body), createdAt: new Date().toISOString() };
      c.messages.push(msg);
      return msg.id;
    });
    c.updatedAt = new Date().toISOString();
    return ids;
  },
  async updateChatMessage(chatId, messageId, body) {
    const m = chats.find((x) => x.id === chatId)?.messages.find((x) => x.id === messageId);
    if (m) m.body = copy(body);
  },
  async deleteChat(businessId, chatId) {
    const i = chats.findIndex((x) => x.businessId === businessId && x.id === chatId);
    if (i >= 0) chats.splice(i, 1);
  },
  async addActivity(businessId, e) {
    if (JSON.stringify(e.detail).length > 8000) throw new Error("activity detail too large");
    activity.push({ id: id(), businessId, kind: e.detail.kind, actor: e.actor ?? "owner", source: e.source, detail: copy(e.detail), createdAt: new Date().toISOString() });
  },
  async listActivity(businessId, limit) {
    return activity
      .filter((a) => a.businessId === businessId)
      .slice(-Math.max(0, limit))
      .reverse()
      .map(({ businessId: _b, ...a }) => copy(a));
  },
};
