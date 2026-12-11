import type { InputSource, Range } from "@platform/engines";

/** Where a fact came from. "simulated" exists in the database enum but is never stored as a fact. */
export type FactSource = InputSource;

/** A fact about a business, before it is stored. Versioned once stored; never overwritten. */
export interface FactInput {
  key: string;
  value: unknown;
  unit: string;
  source: FactSource;
  /** Required for a default: what the assumption is based on. */
  basis?: string;
  /** Date the value describes (YYYY-MM-DD). */
  asOf?: string;
}

export interface StoredFact extends FactInput {
  id: string;
  version: number;
  recordedAt: string;
}

export type MaybeRange = number | Range;

export const SOURCE_LABEL: Record<FactSource, string> = {
  verified: "Verified",
  user_provided: "You told us",
  default: "Assumed",
};

export function indexFacts<T extends FactInput>(facts: T[]): Map<string, T> {
  return new Map(facts.map((f) => [f.key, f]));
}
