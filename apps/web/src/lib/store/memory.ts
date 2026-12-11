import type { FactInput, StoredFact } from "../facts";
import type { Decision, NewDecision, Outcome } from "../decisions/types";
import type { AppUser, Business, BusinessStatus, NewBusiness, Store } from "./types";

/** Demo mode: one pretend user, data held in server memory. Mirrors the database's versioning rules. */
interface MemoryDb {
  businesses: Business[];
  facts: Array<StoredFact & { businessId: string; supersededAt: string | null }>;
  goals: Array<{ businessId: string; kind: string }>;
  locations: Array<{ businessId: string; name: string; city?: string; country: string | null }>;
  decisions: Array<Decision & { businessId: string }>;
}

const g = globalThis as unknown as { __orvexDemoDb?: MemoryDb };
const db = (g.__orvexDemoDb ??= { businesses: [], facts: [], goals: [], locations: [], decisions: [] });
db.decisions ??= [];

const DEMO_USER: AppUser = { id: "demo-user", email: "demo@example.com" };
let seq = 0;
const id = () => `demo-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function resetMemoryStore() {
  db.businesses.length = 0;
  db.facts.length = 0;
  db.goals.length = 0;
  db.locations.length = 0;
  db.decisions.length = 0;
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
  async setBusinessStatus(businessId: string, status: BusinessStatus) {
    const b = db.businesses.find((x) => x.id === businessId);
    if (b) b.status = status;
  },
  async addLocation(businessId, loc) {
    db.locations.push({ businessId, ...loc });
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
};
