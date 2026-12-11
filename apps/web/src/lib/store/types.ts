import type { FactInput, StoredFact } from "../facts";
import type { Decision, NewDecision, Outcome } from "../decisions/types";

export type BusinessStatus = "onboarding" | "active" | "waitlist";

export interface Business {
  id: string;
  name: string;
  industry: string;
  economicModel: string | null;
  country: string | null;
  currency: string;
  timezone: string | null;
  status: BusinessStatus;
}

export type NewBusiness = Omit<Business, "id">;

export interface AppUser {
  id: string;
  email?: string;
}

/** Everything the app reads and writes. One implementation per backend; pages never talk to a database directly. */
export interface Store {
  mode: "demo" | "supabase";
  getUser(): Promise<AppUser | null>;
  /** The signed-in user's most recent business, if any. */
  getMyBusiness(): Promise<Business | null>;
  createBusiness(b: NewBusiness): Promise<Business>;
  setBusinessStatus(id: string, status: BusinessStatus): Promise<void>;
  addLocation(businessId: string, loc: { name: string; city?: string; country: string | null }): Promise<void>;
  /** Each fact becomes a new version; earlier versions are kept. */
  recordFacts(businessId: string, facts: FactInput[]): Promise<void>;
  addGoals(businessId: string, kinds: string[]): Promise<void>;
  currentFacts(businessId: string): Promise<StoredFact[]>;
  goals(businessId: string): Promise<string[]>;
  /** Decision log. A decision's prediction is pinned when it is created and never changes. */
  createDecision(businessId: string, d: NewDecision): Promise<Decision>;
  /** Newest first. */
  listDecisions(businessId: string): Promise<Decision[]>;
  getDecision(businessId: string, id: string): Promise<Decision | null>;
  /** Stores the actual numbers as user_provided facts, then the check-in (with those fact ids) on the decision. */
  recordOutcome(businessId: string, id: string, outcome: Omit<Outcome, "factIds">, facts: FactInput[]): Promise<void>;
}
