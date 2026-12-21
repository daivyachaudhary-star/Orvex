import type { FactInput, StoredFact } from "../facts";
import type { Decision, NewDecision, Outcome } from "../decisions/types";
import type { ActivityEvent, NewActivity } from "../activity/types";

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
  /** From the Estonian business register, when the owner confirmed their company at sign-up. */
  registry?: BusinessRegistry | null;
}

export interface BusinessRegistry {
  code: string;
  legalName: string;
  legalAddress: string | null;
  /** Day the register was read (YYYY-MM-DD). */
  checkedOn: string;
}

export type NewBusiness = Omit<Business, "id" | "registry">;

/** A place where the business operates. Found ones say where they were found. */
export interface LocationInput {
  name: string;
  city?: string;
  country: string | null;
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
  foundVia?: "osm" | "google" | null;
  foundRef?: string | null;
  foundOn?: string | null;
  isPrimary?: boolean;
}

export interface Location extends LocationInput {
  id: string;
}

/** A product or menu item. Shared by the sales tracker and (later) the pricing simulator. */
export interface Offering {
  id: string;
  name: string;
  category: string | null;
  /** Menu price incl. VAT, if the owner gave one. */
  unitPrice: number | null;
  /** Ingredient cost of one, if the owner gave it. */
  unitCost: number | null;
  /** Prepared before it is sold, so leftovers can happen. */
  madeAhead: boolean;
  position: number;
}

export type OfferingInput = Omit<Offering, "id" | "position" | "unitCost"> & { id?: string; position?: number; unitCost?: number | null };

/** Where a day's numbers came from. A connected till is the only "verified" origin. */
export type SalesOrigin = "manual" | "csv" | "till";

export interface SalesRow {
  day: string;
  offeringId: string;
  sold: number;
  unsold: number | null;
  origin: SalesOrigin;
  source: "verified" | "user_provided";
}

export type SalesInput = Pick<SalesRow, "day" | "offeringId" | "sold" | "unsold">;

/**
 * What really happened on one past day, for the backtest: the owner's own numbers.
 * Each field is optional; a blank one stays null and is never filled in.
 */
export interface DayActual {
  day: string;
  /** Takings incl. VAT. Null = not entered (the sales tracker may still give it). */
  revenueGross: number | null;
  /** Receipts that day. */
  customers: number | null;
  /** People on shift through the open hours. */
  staff: number | null;
  source: "verified" | "user_provided";
}

export type DayActualInput = Omit<DayActual, "source">;

/** A saved CHRONOS conversation, as the history list shows it. */
export interface ChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type ChatRole = "user" | "assistant" | "error";

/** One saved message. The body is what the app showed (see lib/chronos/history.ts); the store does not look inside. */
export interface StoredChatMessage {
  id: string;
  role: ChatRole;
  body: unknown;
  createdAt: string;
}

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
  /** The company the owner confirmed in the business register. */
  setRegistry(id: string, registry: BusinessRegistry): Promise<void>;
  addLocation(businessId: string, loc: LocationInput): Promise<void>;
  /** Main location first, then the others in the order they were added. */
  locations(businessId: string): Promise<Location[]>;
  /** Each fact becomes a new version; earlier versions are kept. */
  recordFacts(businessId: string, facts: FactInput[]): Promise<void>;
  addGoals(businessId: string, kinds: string[]): Promise<void>;
  currentFacts(businessId: string): Promise<StoredFact[]>;
  goals(businessId: string): Promise<string[]>;

  /** The live product list (archived products excluded), in display order. */
  offerings(businessId: string): Promise<Offering[]>;
  /** Create (no id) or update (id) products. Returns the live list afterwards. */
  saveOfferings(businessId: string, items: OfferingInput[]): Promise<Offering[]>;
  /** Take a product off the list. Its sales history is kept. */
  archiveOffering(businessId: string, id: string): Promise<void>;
  /** Sales rows from `from` to `to` inclusive (YYYY-MM-DD), archived products included. */
  sales(businessId: string, from: string, to: string): Promise<SalesRow[]>;
  /**
   * Add or replace one row per product and day. The one door for every source: the entry
   * screen, CSV upload and, later, a till connector (which writes server-side with origin "till").
   */
  upsertSales(businessId: string, rows: SalesInput[], origin: Exclude<SalesOrigin, "till">): Promise<number>;
  /** "Enter with each sale": log one tap (qty 1, or -1 to undo) with its time; returns today's new total. */
  recordSale(businessId: string, offeringId: string, qty: number): Promise<number>;
  /**
   * Remove every daily sales row and per-sale tap of one business. Returns how many of each went.
   * taps is null when the per-sale log couldn't be cleared (migration 20261221140000_sales_delete_all.sql not applied yet).
   */
  deleteAllSales(businessId: string): Promise<{ rows: number; taps: number | null }>;

  /** Past days the owner recorded for the backtest, `from`..`to` inclusive, oldest first. */
  dayActuals(businessId: string, from: string, to: string): Promise<DayActual[]>;
  /** Add or replace one day's numbers (tagged user_provided). */
  upsertDayActual(businessId: string, row: DayActualInput): Promise<void>;
  deleteDayActual(businessId: string, day: string): Promise<void>;

  /** Decision log. A decision's prediction is pinned when it is created and never changes. */
  createDecision(businessId: string, d: NewDecision): Promise<Decision>;
  /** Newest first. */
  listDecisions(businessId: string): Promise<Decision[]>;
  getDecision(businessId: string, id: string): Promise<Decision | null>;
  /** Stores the actual numbers as user_provided facts, then the check-in (with those fact ids) on the decision. */
  recordOutcome(businessId: string, id: string, outcome: Omit<Outcome, "factIds">, facts: FactInput[]): Promise<void>;

  /**
   * Saved CHRONOS conversations. Each belongs to the signed-in user in this business; nobody else
   * can read or change it. Newest first.
   */
  listChats(businessId: string): Promise<ChatSummary[]>;
  /** One conversation with its messages, oldest first; null if it isn't this user's. */
  getChat(businessId: string, id: string): Promise<{ chat: ChatSummary; messages: StoredChatMessage[] } | null>;
  createChat(businessId: string, title: string): Promise<ChatSummary>;
  /** Appends messages in order and marks the conversation as just used. Returns the new message ids. */
  addChatMessages(chatId: string, messages: Array<{ role: ChatRole; body: unknown }>): Promise<string[]>;
  /** Replaces one message's body (an answer whose proposal the owner confirmed or dismissed). */
  updateChatMessage(chatId: string, messageId: string, body: unknown): Promise<void>;
  /** Deletes the conversation and all its messages. */
  deleteChat(businessId: string, id: string): Promise<void>;

  /** Activity log: append-only. Events can be added and read, never changed or deleted. */
  addActivity(businessId: string, e: NewActivity): Promise<void>;
  /** Newest first. */
  listActivity(businessId: string, limit: number): Promise<ActivityEvent[]>;
}
