import { z } from "zod";

/**
 * Where a number came from. Shown to the owner next to every value.
 * - verified:      from an integration or uploaded export (POS, accounting)
 * - user_provided: the owner typed it
 * - default:       a platform assumption; must state its basis
 * - simulated:     produced by an engine; never stored back as a fact
 */
export const SourceSchema = z.enum(["verified", "user_provided", "default", "simulated"]);
export type Source = z.infer<typeof SourceSchema>;

/** Inputs can never be "simulated": an engine output is not a fact. */
export const InputSourceSchema = z.enum(["verified", "user_provided", "default"]);
export type InputSource = z.infer<typeof InputSourceSchema>;

/** A low / most-likely / high estimate. Sampled as a triangular distribution. */
export const RangeSchema = z
  .object({ low: z.number(), mode: z.number(), high: z.number() })
  .refine((r) => r.low <= r.mode && r.mode <= r.high, { message: "range must satisfy low <= mode <= high" });
export type Range = z.infer<typeof RangeSchema>;

export const UncertainSchema = z.union([z.number(), RangeSchema]);
export type Uncertain = z.infer<typeof UncertainSchema>;

/** Wraps any value schema with provenance. A default must say what it is based on. */
export function sourced<T extends z.ZodType>(value: T) {
  return z
    .object({
      value,
      source: InputSourceSchema,
      basis: z.string().min(1).optional(),
      asOf: z.string().optional(),
    })
    .refine((v) => v.source !== "default" || Boolean(v.basis), {
      message: "a default value must state its basis",
      path: ["basis"],
    });
}

export const SourcedNumberSchema = sourced(z.number());
export const SourcedUncertainSchema = sourced(UncertainSchema);
export type SourcedNumber = z.infer<typeof SourcedNumberSchema>;
export type SourcedUncertain = z.infer<typeof SourcedUncertainSchema>;

export function toRange(v: Uncertain): Range {
  return typeof v === "number" ? { low: v, mode: v, high: v } : v;
}

export function isUncertain(r: Range): boolean {
  return r.low < r.high;
}

/** One line of "what this result assumed", returned with every simulation. */
export interface AssumptionRecord {
  key: string;
  label: string;
  value: number | Range;
  unit: string;
  source: InputSource;
  basis?: string;
}
