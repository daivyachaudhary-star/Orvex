import { z } from "zod";
import {
  InputSourceSchema,
  SourcedNumberSchema,
  SourcedUncertainSchema,
  sourced,
} from "../../core/provenance";

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const WeekdaySchema = z.enum(WEEKDAYS);
export type Weekday = z.infer<typeof WeekdaySchema>;

const Hour = z.number().int().min(0).max(23);
/** Exclusive end hour: close 18 means the last open hour is 17:00–18:00. */
const EndHour = z.number().int().min(1).max(24);
const Days = z.array(WeekdaySchema).min(1);

const HourSpan = <T extends z.ZodRawShape>(shape: T, from: string, to: string) =>
  z.object(shape).refine((s: any) => s[to] > s[from], { message: `${to} must be after ${from}`, path: [to] });

export const OpeningBlockSchema = HourSpan({ days: Days, open: Hour, close: EndHour }, "open", "close");

export const StaffBlockSchema = HourSpan(
  { days: Days, fromHour: Hour, toHour: EndHour, staff: z.number().int().min(0) },
  "fromHour",
  "toHour",
);

/** Average covers (transactions) per clock hour for the listed days. Index 0 = 00:00–01:00. */
export const DemandBlockSchema = z
  .object({
    days: Days,
    coversByHour: z.array(z.number().min(0)).length(24),
    source: InputSourceSchema,
    basis: z.string().min(1).optional(),
    asOf: z.string().optional(),
  })
  .refine((v) => v.source !== "default" || Boolean(v.basis), {
    message: "a default value must state its basis",
    path: ["basis"],
  });

/** Assumptions with platform defaults. Any of them can be overridden with the owner's own value. */
export const CafeAssumptionsSchema = z
  .object({
    /** Multiplier on the whole demand curve: how far real traffic may sit from the stated curve. */
    demandLevel: SourcedUncertainSchema.optional(),
    /** Week-to-week variation of each hour's covers, as a coefficient of variation. */
    hourlyNoiseCv: SourcedNumberSchema.optional(),
    /** Covers one staff member can serve in an hour at full pace. */
    coversPerStaffHour: SourcedUncertainSchema.optional(),
    /** Share of a closed hour's customers who come in another hour the same day instead. */
    closedHourRecapture: SourcedUncertainSchema.optional(),
    /** Covers in a newly opened hour, as a share of the nearest existing hour's covers. */
    newHourDemandFactor: SourcedUncertainSchema.optional(),
    /**
     * Price elasticity of demand for the café's items: % change in items sold per 1% change in price.
     * Negative (a price rise sells fewer). Used only by price scenarios. Replace the default once
     * the owner has measured it (for example with a two-week price test).
     */
    priceElasticity: SourcedUncertainSchema.optional(),
    /**
     * Minutes of waiting in the queue after which customers start to give up. Used with
     * slowServiceLoss: the model works out, from queueing theory, the share of each hour's customers
     * who would wait longer than this, given how many staff are on and how busy the hour is.
     */
    waitPatienceMinutes: SourcedUncertainSchema.optional(),
    /**
     * Of the customers who would face a wait longer than waitPatienceMinutes, the share the café loses:
     * people who walk away from the queue plus visits lost because they come back less often.
     * 0 turns the service-quality effect off.
     */
    slowServiceLoss: SourcedUncertainSchema.optional(),
    /**
     * What one hour of the owner's own time is worth to them, in the business currency (v0.4.0).
     * Only used by owner_off scenarios, to set the hours the owner gets back against what they cost.
     * Not cash: it never enters operating profit.
     */
    ownerHourValue: SourcedUncertainSchema.optional(),
  })
  .superRefine((a, ctx) => {
    const span = (x: { value: number | { low: number; high: number } } | undefined) =>
      x === undefined ? undefined : typeof x.value === "number" ? { lo: x.value, hi: x.value } : { lo: x.value.low, hi: x.value.high };
    const w = span(a.waitPatienceMinutes);
    if (w && (w.lo <= 0 || w.hi > 120))
      ctx.addIssue({ code: "custom", path: ["waitPatienceMinutes"], message: "wait patience must be above 0 and at most 120 minutes" });
    const l = span(a.slowServiceLoss);
    if (l && (l.lo < 0 || l.hi > 1))
      ctx.addIssue({ code: "custom", path: ["slowServiceLoss"], message: "slow-service loss must be between 0 and 1" });
    const o = span(a.ownerHourValue);
    if (o && (o.lo < 0 || o.hi > 10_000))
      ctx.addIssue({ code: "custom", path: ["ownerHourValue"], message: "owner hour value must be between 0 and 10000" });
    const v = a.priceElasticity?.value;
    if (v === undefined) return;
    const hi = typeof v === "number" ? v : v.high;
    const lo = typeof v === "number" ? v : v.low;
    if (hi > 0 || lo < -10)
      ctx.addIssue({ code: "custom", path: ["priceElasticity"], message: "price elasticity must be between -10 and 0" });
  })
  .default({});

export const CafeInputSchema = z
  .object({
    business: z.object({
      name: z.string().min(1),
      currency: z.string().length(3),
      timezone: z.string().optional(),
    }),
    openingHours: sourced(z.array(OpeningBlockSchema).min(1)),
    demand: z.array(DemandBlockSchema).min(1),
    staffing: sourced(z.array(StaffBlockSchema)),
    /** Average spend per cover, net of VAT. */
    avgTicketNet: SourcedUncertainSchema,
    /** Food and drink cost as a share of net revenue. */
    foodCostShare: SourcedUncertainSchema.optional(),
    /** Fully loaded cost of one staff hour (wage plus employer taxes). */
    staffHourlyCost: SourcedNumberSchema,
    /** Rent and other costs that do not change with opening hours, per week. */
    fixedCostsWeekly: SourcedNumberSchema,
    /** Utilities and consumables that only run while open, per open hour. */
    runningCostPerOpenHour: SourcedUncertainSchema.optional(),
    /** Fewest staff allowed on the floor while open. */
    minStaffWhenOpen: SourcedNumberSchema.optional(),
    assumptions: CafeAssumptionsSchema,
  })
  .superRefine((input, ctx) => {
    const seen = new Set<string>();
    input.openingHours.value.forEach((b, i) =>
      b.days.forEach((d) => {
        if (seen.has(d))
          ctx.addIssue({ code: "custom", path: ["openingHours", "value", i], message: `${d} has more than one opening block` });
        seen.add(d);
      }),
    );
    const demandDays = new Set<string>();
    input.demand.forEach((b, i) =>
      b.days.forEach((d) => {
        if (demandDays.has(d)) ctx.addIssue({ code: "custom", path: ["demand", i], message: `${d} has more than one demand curve` });
        demandDays.add(d);
      }),
    );
    for (const d of seen)
      if (!demandDays.has(d)) ctx.addIssue({ code: "custom", path: ["demand"], message: `${d} is open but has no demand curve` });
  });

export type CafeInput = z.infer<typeof CafeInputSchema>;

const NewHourCoversSchema = SourcedUncertainSchema;

/** Largest price cut and rise a scenario accepts. Elasticity estimates mean little far outside ±25%. */
export const PRICE_CHANGE_LIMITS = { min: -0.5, max: 1 } as const;

export const ScenarioChangeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("set_staff"),
    days: Days,
    fromHour: Hour,
    toHour: EndHour,
    staff: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal("set_hours"),
    days: Days,
    /** Omit open and close together to close the listed days entirely. */
    open: Hour.optional(),
    close: EndHour.optional(),
    /** Owner's own estimate of covers in each newly opened hour. Without it a default factor is used. */
    newHourCovers: NewHourCoversSchema.optional(),
  }),
  z.object({
    /**
     * The owner stops working on the floor in these hours (v0.4.0). Assumes the owner is one of the people
     * on shift there today and draws no wage for it. cover "hire": a paid employee takes the owner's place,
     * so the same number of people serve and labour cost rises by one staff hour per hour. cover "none":
     * nobody replaces the owner, so one fewer person serves and labour cost does not change.
     * Closed hours and hours with nobody on shift are skipped.
     */
    kind: z.literal("owner_off"),
    days: Days,
    fromHour: Hour,
    toHour: EndHour,
    cover: z.enum(["hire", "none"]),
  }),
  z.object({
    kind: z.literal("set_price"),
    /** Relative price change on the affected items, e.g. 0.1 for +10%, -0.05 for −5%. Applies every day. */
    priceChange: z.number().min(PRICE_CHANGE_LIMITS.min).max(PRICE_CHANGE_LIMITS.max),
    /**
     * Share of today's sales (excl. VAT) that the changed items make up, e.g. 0.6 for "coffee is
     * about 60% of what we sell". Omit for the whole menu (1).
     */
    salesShare: SourcedUncertainSchema.optional(),
  }),
]);

export const CafeScenarioSchema = z.object({
  name: z.string().min(1),
  changes: z.array(ScenarioChangeSchema).default([]),
}).superRefine((s, ctx) => {
  s.changes.forEach((c, i) => {
    if ((c.kind === "set_staff" || c.kind === "owner_off") && c.toHour <= c.fromHour)
      ctx.addIssue({ code: "custom", path: ["changes", i, "toHour"], message: "toHour must be after fromHour" });
    if (c.kind === "set_hours") {
      if ((c.open === undefined) !== (c.close === undefined))
        ctx.addIssue({ code: "custom", path: ["changes", i], message: "give both open and close, or neither to close the day" });
      else if (c.open !== undefined && c.close! <= c.open)
        ctx.addIssue({ code: "custom", path: ["changes", i, "close"], message: "close must be after open" });
    }
    if (c.kind === "set_price") {
      if (c.priceChange === 0) ctx.addIssue({ code: "custom", path: ["changes", i, "priceChange"], message: "a price change of 0 changes nothing" });
      const v = c.salesShare?.value;
      if (v !== undefined) {
        const lo = typeof v === "number" ? v : v.low;
        const hi = typeof v === "number" ? v : v.high;
        if (lo <= 0 || hi > 1)
          ctx.addIssue({ code: "custom", path: ["changes", i, "salesShare"], message: "salesShare must be above 0 and at most 1" });
      }
    }
  });
  if (s.changes.filter((c) => c.kind === "set_price").length > 1)
    ctx.addIssue({ code: "custom", path: ["changes"], message: "one price change per scenario; run several scenarios to compare" });
});

export type ScenarioChange = z.infer<typeof ScenarioChangeSchema>;
export type CafeScenario = z.infer<typeof CafeScenarioSchema>;
