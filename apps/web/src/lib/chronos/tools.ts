/**
 * CHRONOS tools. The model can only learn about the business, and only get numbers, through these.
 * Calculations happen in the engine (run_simulation); writes only become proposals that the owner
 * confirms in the app (propose_fact_update, log_decision).
 */
import { z } from "zod";
import type { Store } from "../store/types";
import { runScenario, loadSimulationSetup, type RunResult } from "../simulate/run";
import { presetsFor, WEEKDAYS, PRICE_PERCENT, type ScenarioDraft } from "../simulate/scenario";
import { loadSalesSetup, computeInsights } from "../sales/insights";
import { compareOutcome } from "../decisions/compare";
import { EDITABLE, buildEditedFact } from "../profile/editable";
import { CAFE_FACT_KEYS } from "../onboarding/cafe";
import type { OutcomeChart, Proposal, SimRef, ToolSpec } from "./types";

const Weekday = z.enum(WEEKDAYS);
const Hour = z.number().int().min(0).max(24);

const StaffChange = z.object({
  kind: z.literal("set_staff"),
  days: z.array(Weekday).min(1),
  fromHour: Hour.describe("First hour, 0-23"),
  toHour: Hour.describe("Exclusive end hour: 14 means until 14:00"),
  staff: z.number().int().min(0).max(50),
});
const HoursChange = z.object({
  kind: z.literal("set_hours"),
  days: z.array(Weekday).min(1),
  closed: z.boolean().describe("true closes these days entirely"),
  open: Hour,
  close: Hour.describe("Exclusive closing hour: 18 means closes at 18:00"),
  newHourCovers: z
    .object({ low: z.number().min(0), high: z.number().min(0) })
    .nullable()
    .optional()
    .describe("Only if the OWNER said how many customers a newly opened hour would bring. Never guess it yourself."),
});

const OwnerOff = z.object({
  kind: z.literal("owner_off"),
  days: z.array(Weekday).min(1),
  fromHour: Hour.describe("First hour the owner is away, 0-23"),
  toHour: Hour.describe("Exclusive end hour: 18 means until 18:00"),
  cover: z
    .enum(["hire", "none"])
    .describe("hire = a new paid person works instead of the owner (same number on shift); none = nobody replaces the owner (one fewer on shift)"),
});

const PriceChange = z.object({
  kind: z.literal("set_price"),
  percent: z.number().min(PRICE_PERCENT.min).max(PRICE_PERCENT.max).refine((n) => n !== 0, "must not be 0").describe("Price change in percent: 10 = +10%, -5 = -5%"),
  scope: z.enum(["all", "part"]).describe("all = whole menu; part = only some items (e.g. coffee and drinks)"),
  sharePercent: z.number().min(1).max(100).describe("For scope part: share of today's sales those items make up, in percent. Ask the owner; 50 if unknown and say so."),
});

export const TOOL_INPUTS = {
  get_profile: z.object({}),
  run_simulation: z.object({
    name: z.string().min(1).max(120).describe("Short name of the what-if, in the owner's language"),
    preset: z.string().optional().describe("Id of a ready-made change from get_profile's presets. Use this OR changes."),
    kind: z.enum(["staffing", "hours", "price", "owner"]).optional(),
    changes: z.array(z.discriminatedUnion("kind", [StaffChange, HoursChange, PriceChange, OwnerOff])).max(7).optional(),
  }),
  compare_simulations: z.object({
    simulationIds: z.array(z.string()).min(2).max(4).describe("Ids of simulations already run in this conversation"),
  }),
  scan_ideas: z.object({}),
  list_decisions: z.object({}),
  get_sales_insights: z.object({}),
  get_result: z.object({ simulationId: z.string() }),
  propose_fact_update: z.object({
    key: z.enum(EDITABLE.map((e) => e.key) as [string, ...string[]]),
    value: z.unknown().describe(
      "opening_hours: {weekday,saturday,sunday} each {open,close} or \"closed\"; customers_per_day: {weekday,weekend}; staff_on_shift: {weekday,weekend} whole people; food_cost_share and vat_rate: percent 0-100; owner_hour_value: what one hour of the owner's own time is worth to them, per hour; others: one number in the business currency.",
    ),
    reason: z.string().max(300).describe("What the owner said that this is based on"),
  }),
  log_decision: z.object({
    title: z.string().min(1).max(160).describe("The decision, in the owner's words"),
    note: z.string().max(500).optional(),
    simulationId: z.string().optional().describe("The simulation the decision is based on. Required: the decision log pins that simulation's prediction."),
  }),
};

export type ToolName = keyof typeof TOOL_INPUTS;

const DESCRIPTIONS: Record<ToolName, string> = {
  get_profile:
    "Read the business profile: every stored fact with its value, unit and source (user_provided = the owner told us, default = our assumption, verified = from their systems), today's week (hours and staff per day) and ready-made what-if presets. Call this before talking about the business's numbers.",
  run_simulation:
    "Run a what-if on staffing, opening hours, prices, or the owner's own time (owner_off: the owner stops working in some hours, a new paid person covers or nobody does) with the simulation engine. One kind of change per run. Returns simulated ranges (p10/p50/p90) for the week, the verdict, the chance profit goes up, what moves the answer most and which inputs are assumptions. Results are simulations, not predictions.",
  compare_simulations:
    "Compare two to four simulations from this conversation side by side: likely weekly profit change, range, chance profit goes up, verdict. Includes which one ranks first and the gap between them, already calculated.",
  scan_ideas:
    "Run every ready-made change that fits this business's week (staffing, hours, prices) and rank them by likely weekly profit change. Use it when the owner asks what they could improve or where the opportunities are. Simulations, not predictions.",
  list_decisions:
    "The owner's decision log: each decision with its status, dates, the profit change the simulation predicted when it was recorded, and, after a check-in, the actual numbers compared with the prediction.",
  get_sales_insights:
    "What the owner recorded in the sales tracker (their own numbers, source user_provided): days recorded, best weekday, average units and revenue per weekday, top items, leftovers and waste rate, and how much to make tomorrow. Says when there is too little data.",
  get_result: "Full detail of a simulation already run in this conversation: every metric before/after/change, every assumption and its source.",
  propose_fact_update:
    "Propose replacing a profile number with one the owner just told you. Nothing is saved: the owner sees a confirm button. Only use numbers the owner actually stated.",
  log_decision:
    "Propose writing a decision the owner says they have made (or will try) into their decision log. Nothing is saved until the owner confirms.",
};

export function toolSpecs(): ToolSpec[] {
  return (Object.keys(TOOL_INPUTS) as ToolName[]).map((name) => {
    const schema = z.toJSONSchema(TOOL_INPUTS[name], { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    delete schema.$schema;
    return { name, description: DESCRIPTIONS[name], inputSchema: schema };
  });
}

// ------------------------------------------------------------------ execution

export interface ToolContext {
  store: Store;
  currency: string;
  today: string;
  /** Simulations of this conversation, earlier ones first. New runs are appended. */
  sims: SimRef[];
  nextId: (prefix: "sim" | "prop") => string;
}

export interface ToolOutcome {
  output: unknown;
  isError: boolean;
  summary: string;
  sim?: SimRef;
  proposal?: Proposal;
  profileSources?: { user_provided: number; default: number; verified: number };
  assumedKeys?: string[];
  /** For the app, not the model: the spread of this simulation's weeks, drawn under the answer. */
  outcome?: OutcomeChart;
}

const err = (message: string, summary = message): ToolOutcome => ({ output: { error: message }, isError: true, summary });

const p50 = (r: Record<string, { p50: number }>, keys: string[]) => Object.fromEntries(keys.filter((k) => r[k]).map((k) => [k, r[k]!.p50]));
const range = (x: { p10: number; p50: number; p90: number; unit: string }) => ({ p10: x.p10, p50: x.p50, p90: x.p90, unit: x.unit });

type OkRun = Extract<RunResult, { ok: true }>;

function outcomeOf(sim: SimRef, run: OkRun): OutcomeChart {
  const d = run.result.delta.operatingProfit!;
  const h = run.result.detail.profitChangeSpread;
  return { simulationId: sim.id, name: sim.name, currency: d.unit.split("/")[0] ?? "", p10: d.p10, p50: d.p50, p90: d.p90, chanceUp: d.probabilityPositive, runs: h.runs, bins: h.bins };
}

function assumedKeys(run: OkRun): string[] {
  return [...run.inputs.filter((i) => i.source === "default").map((i) => i.key), ...run.result.assumptionsUsed.filter((a) => a.source === "default").map((a) => a.key)];
}

/** For owner_off runs: the owner's hours back set against what they cost in cash. */
function ownerSummary(run: OkRun) {
  const r = run.result;
  const o = r.detail.owner;
  if (!o) return undefined;
  return {
    hoursBackPerWeek: o.hoursFreed,
    cover: o.cover,
    breakEvenHourValue: o.breakEvenHourValue,
    breakEvenNote: "The change is worth its cash cost only if one hour of the owner's own time is worth more than this to them.",
    ownerHourValue: { low: o.hourValue.low, likely: o.hourValue.mode, high: o.hourValue.high, source: o.hourValueSource },
    weeklyCashAndTimeTogether: range(r.delta.profitWithOwnerTime!),
    note: "weeklyProfitChange is cash only. weeklyCashAndTimeTogether adds the owner's hours back at ownerHourValue, which is not cash.",
  };
}

function compactRun(sim: SimRef, run: OkRun) {
  const r = run.result;
  const d = r.delta;
  const owner = ownerSummary(run);
  return {
    ...(owner ? { ownerTime: owner } : {}),
    simulationId: sim.id,
    name: sim.name,
    source: "simulated",
    note: "Simulated range from the owner's numbers and our assumptions. Not a prediction.",
    verdict: r.verdict,
    chanceProfitUp: d.operatingProfit!.probabilityPositive,
    weeklyProfitChange: range(d.operatingProfit!),
    rangeMeaning: { simulatedWeeksInside: 8, outOf: 10, note: "p10 to p90: 8 of 10 simulated weeks fall in this range" },
    todayLikely: p50(r.baseline, ["operatingProfit", "revenue", "labourCost"]),
    withChangeLikely: p50(r.scenario, ["operatingProfit", "revenue", "labourCost"]),
    likelyChanges: p50(d, ["revenue", "labourCost", "coversLostToCapacity", "coversLostToClosedHours"]),
    whatMovesItMost: r.drivers.slice(0, 2).map((x) => ({ key: x.key, profitChangeAtLow: x.atLow, profitChangeAtHigh: x.atHigh })),
    warnings: r.warnings.map((w) => ({ code: w.code, severity: w.severity, message: w.message })),
    assumedInputs: assumedKeys(run),
    ownerInputs: [...run.inputs.filter((i) => i.source !== "default").map((i) => i.key), ...r.assumptionsUsed.filter((a) => a.source !== "default").map((a) => a.key)],
  };
}

function fullRun(sim: SimRef, run: OkRun) {
  const r = run.result;
  const metrics = Object.keys(r.delta).map((k) => ({ metric: k, today: range(r.baseline[k]!), withChange: range(r.scenario[k]!), change: range(r.delta[k]!) }));
  return {
    simulationId: sim.id,
    name: sim.name,
    source: "simulated",
    note: "Simulated ranges (p10/p50/p90). Not a prediction.",
    changesTried: sim.draft.changes,
    verdict: r.verdict,
    chanceProfitUp: r.delta.operatingProfit!.probabilityPositive,
    metrics,
    drivers: r.drivers.map((x) => ({ key: x.key, profitChangeAtLow: x.atLow, profitChangeAtHigh: x.atHigh, unit: x.unit })),
    assumptions: r.assumptionsUsed.map((a) => ({ key: a.key, value: a.value, unit: a.unit, source: a.source })),
    inputs: run.inputs.map((i) => ({ key: i.key, source: i.source })),
    warnings: r.warnings.map((w) => ({ code: w.code, message: w.message })),
    engine: `${r.engine.id} v${r.engine.version}`,
  };
}

async function getProfile(ctx: ToolContext): Promise<ToolOutcome> {
  const biz = await ctx.store.getMyBusiness();
  if (!biz) return err("no business profile yet");
  const facts = await ctx.store.currentFacts(biz.id);
  const setup = await loadSimulationSetup(ctx.store);
  const counts = { user_provided: 0, default: 0, verified: 0 };
  for (const f of facts) counts[f.source]++;
  return {
    output: {
      business: { name: biz.name, industry: biz.industry, currency: biz.currency, country: biz.country },
      facts: facts.map((f) => ({
        key: f.key,
        // The day shape is 24 weights: not useful to quote, and it would widen what the number guard accepts.
        value: f.key === CAFE_FACT_KEYS.dayShape ? "typical café pattern (morning and lunch peaks)" : f.value,
        unit: f.unit,
        source: f.source,
        ...(f.basis ? { basis: f.basis } : {}),
      })),
      week: setup.ok ? setup.today : null,
      presets: setup.ok ? presetsFor(setup.today).map((p) => ({ id: p.id, kind: p.kind, values: p.values, changes: p.changes })) : [],
    },
    isError: false,
    summary: biz.name,
    profileSources: counts,
  };
}

async function runSimulation(ctx: ToolContext, input: z.infer<(typeof TOOL_INPUTS)["run_simulation"]>): Promise<ToolOutcome> {
  let draft: ScenarioDraft | null = null;
  if (input.preset) {
    const setup = await loadSimulationSetup(ctx.store);
    if (!setup.ok) return err(setup.error);
    const p = presetsFor(setup.today).find((x) => x.id === input.preset);
    if (!p) return err(`unknown preset "${input.preset}"; call get_profile for the list`);
    draft = { kind: p.kind, changes: p.changes };
  } else if (input.changes?.length) {
    const hasPrice = input.changes.some((c) => c.kind === "set_price");
    if (hasPrice && (input.changes.length > 1 || input.changes.some((c) => c.kind !== "set_price"))) return err("a price change must be the only change in its run");
    const hasOwner = input.changes.some((c) => c.kind === "owner_off");
    if (hasOwner && input.changes.some((c) => c.kind !== "owner_off")) return err("owner_off changes must not be mixed with other kinds in one run");
    const kind = hasPrice ? "price" : hasOwner ? "owner" : input.kind === "staffing" || input.kind === "hours" ? input.kind : input.changes.every((c) => c.kind === "set_staff") ? "staffing" : "hours";
    draft = { kind, changes: input.changes.map((c) => (c.kind === "set_hours" ? { ...c, newHourCovers: c.newHourCovers ?? null } : c)) };
  }
  if (!draft) return err("give a preset or at least one change");
  const run = await runScenario(ctx.store, draft, input.name);
  if (!run.ok) return err(run.error === "invalid" ? "the change is not valid (check days and that end hours are after start hours)" : run.error, input.name);
  const sim: SimRef = { id: ctx.nextId("sim"), name: input.name, draft };
  ctx.sims.push(sim);
  return { output: compactRun(sim, run), isError: false, summary: input.name, sim, assumedKeys: assumedKeys(run), outcome: outcomeOf(sim, run) };
}

const pct = (x: number) => Math.round(x * 100);

async function compareSims(ctx: ToolContext, input: { simulationIds: string[] }): Promise<ToolOutcome> {
  const rows: Array<{ simulationId: string; name: string; verdict: string; profitChangeLikely: number; profitChangeLow: number; profitChangeHigh: number; chanceProfitUpPercent: number; unit: string }> = [];
  const assumed = new Set<string>();
  for (const id of [...new Set(input.simulationIds)]) {
    const sim = ctx.sims.find((s) => s.id === id);
    if (!sim) return err(`no simulation "${id}" in this conversation`);
    const run = await runScenario(ctx.store, sim.draft, sim.name);
    if (!run.ok) return err(run.error, sim.name);
    const d = run.result.delta.operatingProfit!;
    assumedKeys(run).forEach((k) => assumed.add(k));
    rows.push({ simulationId: id, name: sim.name, verdict: run.result.verdict, profitChangeLikely: Math.round(d.p50), profitChangeLow: Math.round(d.p10), profitChangeHigh: Math.round(d.p90), chanceProfitUpPercent: pct(d.probabilityPositive), unit: d.unit });
  }
  if (rows.length < 2) return err("need two different simulations");
  const ranked = [...rows].sort((a, b) => b.profitChangeLikely - a.profitChangeLikely);
  return {
    output: {
      source: "simulated",
      note: "Same engine, same profile, same random seed: the difference comes from the changes. Not a prediction.",
      ranked,
      gapBetweenFirstAndSecond: ranked[0]!.profitChangeLikely - ranked[1]!.profitChangeLikely,
    },
    isError: false,
    summary: ranked.map((r) => r.name).join(" / "),
    assumedKeys: [...assumed],
  };
}

/** How many profile numbers came from the owner and how many are our assumptions. */
async function profileCounts(ctx: ToolContext) {
  const biz = await ctx.store.getMyBusiness();
  const counts = { user_provided: 0, default: 0, verified: 0 };
  if (biz) for (const f of await ctx.store.currentFacts(biz.id)) counts[f.source]++;
  return counts;
}

async function scanIdeas(ctx: ToolContext): Promise<ToolOutcome> {
  const setup = await loadSimulationSetup(ctx.store);
  if (!setup.ok) return err(setup.error);
  const ideas: Array<{ preset: string; kind: string; values: Record<string, string | number>; changes: unknown[]; verdict: string; profitChangeLikely: number; profitChangeLow: number; profitChangeHigh: number; chanceProfitUpPercent: number; unit: string }> = [];
  const assumed = new Set<string>();
  for (const p of presetsFor(setup.today)) {
    const run = await runScenario(ctx.store, { kind: p.kind, changes: p.changes }, p.id);
    if (!run.ok) continue;
    const d = run.result.delta.operatingProfit!;
    assumedKeys(run).forEach((k) => assumed.add(k));
    // The changes go out too, so hours named in a preset's label (e.g. "12–14") are checked numbers.
    ideas.push({ preset: p.id, kind: p.kind, values: p.values, changes: p.changes, verdict: run.result.verdict, profitChangeLikely: Math.round(d.p50), profitChangeLow: Math.round(d.p10), profitChangeHigh: Math.round(d.p90), chanceProfitUpPercent: pct(d.probabilityPositive), unit: d.unit });
  }
  ideas.sort((a, b) => b.profitChangeLikely - a.profitChangeLikely);
  return {
    output: { source: "simulated", note: "Ready-made changes on the owner's own week, ranked by likely weekly profit change. Simulations, not predictions.", tried: ideas.length, ideas },
    isError: false,
    summary: String(ideas.length),
    assumedKeys: [...assumed],
    profileSources: await profileCounts(ctx),
  };
}

async function listDecisions(ctx: ToolContext): Promise<ToolOutcome> {
  const biz = await ctx.store.getMyBusiness();
  if (!biz) return err("no business profile yet");
  const all = await ctx.store.listDecisions(biz.id);
  const items = all.slice(0, 10).map((d) => {
    const p = d.prediction.metrics.operatingProfit?.delta;
    const cmp = d.outcome ? compareOutcome(d, d.outcome) : null;
    return {
      decisionId: d.id,
      title: d.title,
      status: d.status,
      decidedOn: d.decidedOn,
      checkInOn: d.checkInOn,
      checkInDue: !d.outcome && d.checkInOn <= ctx.today,
      predictedProfitChange: p ? { likely: Math.round(p.p50), low: Math.round(p.p10), high: Math.round(p.p90) } : null,
      checkedIn: Boolean(d.outcome),
      ...(cmp
        ? {
            actualVsPredicted: cmp.checks.map((c) => ({ metric: c.metric, actual: Math.round(c.actual), predictedLikely: Math.round(c.predicted.p50), position: c.position })),
            insideRange: cmp.inside,
            checkedMetrics: cmp.checks.length,
            likelyReason: cmp.explanations[0] ? { code: cmp.explanations[0].code, direction: cmp.explanations[0].direction } : null,
          }
        : {}),
    };
  });
  return { output: { currency: biz.currency, total: all.length, shown: items.length, decisions: items }, isError: false, summary: String(all.length) };
}

async function salesInsights(ctx: ToolContext): Promise<ToolOutcome> {
  const setup = await loadSalesSetup(ctx.store);
  if (!setup.ok) return err(setup.error);
  if (!setup.menu.length) return { output: { source: "user_provided", daysRecorded: 0, menuItems: 0 }, isError: false, summary: "0" };
  const { insights: x } = await computeInsights(ctx.store, setup.business, setup.menu, setup.today);
  const top = [...x.products].sort((a, b) => b.totalSold - a.totalSold);
  const wasteful = x.products.filter((p) => p.wasteRate !== null && p.wasteRate > 0).sort((a, b) => (b.wasteRate ?? 0) - (a.wasteRate ?? 0));
  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
  return {
    output: {
      source: "user_provided",
      note: "Arithmetic on what the owner recorded. Not a simulation.",
      currency: setup.business.currency,
      menuItems: setup.menu.length,
      daysRecorded: x.daysRecorded,
      firstDay: x.firstDay,
      lastDay: x.lastDay,
      daysUntilSuggestions: x.daysUntilSuggestions,
      bestWeekday: x.bestWeekday === null ? null : DAYS[x.bestWeekday],
      weekdays: x.weekdays.filter((w) => w.daysRecorded > 0).map((w) => ({ day: DAYS[w.weekday], daysRecorded: w.daysRecorded, avgUnits: Math.round(w.avgUnits), avgRevenue: w.avgRevenue === null ? null : Math.round(w.avgRevenue) })),
      topItems: top.slice(0, 3).map((p) => ({ name: p.name, totalSold: p.totalSold, avgSoldPerDay: Math.round(p.avgSoldPerDay * 10) / 10 })),
      mostLeftOver: wasteful.slice(0, 2).map((p) => ({ name: p.name, wastePercent: pct(p.wasteRate ?? 0), totalUnsold: p.totalUnsold })),
      totals: { sold: x.totals.sold, unsold: x.totals.unsold, wastePercent: x.totals.wasteRate === null ? null : pct(x.totals.wasteRate) },
      makeTomorrow: x.suggestions.filter((s) => s.status === "estimate").slice(0, 4).map((s) => (s.status === "estimate" ? { name: s.name, low: s.low, high: s.high, oftenSoldOut: s.oftenSoldOut } : null)),
    },
    isError: false,
    summary: String(x.daysRecorded),
  };
}

async function getResult(ctx: ToolContext, input: { simulationId: string }): Promise<ToolOutcome> {
  const sim = ctx.sims.find((s) => s.id === input.simulationId);
  if (!sim) return err(`no simulation "${input.simulationId}" in this conversation`);
  // Same seed, same inputs → same numbers. If the owner edited the profile since, this reflects the new profile.
  const run = await runScenario(ctx.store, sim.draft, sim.name);
  if (!run.ok) return err(run.error, sim.name);
  return { output: fullRun(sim, run), isError: false, summary: sim.name, assumedKeys: assumedKeys(run), outcome: outcomeOf(sim, run) };
}

async function proposeFact(ctx: ToolContext, input: z.infer<(typeof TOOL_INPUTS)["propose_fact_update"]>): Promise<ToolOutcome> {
  const built = buildEditedFact(input.key, input.value, ctx.currency, ctx.today);
  if (!built.ok) return err(`value does not fit ${input.key}; see the value format in the tool description`, input.key);
  const proposal: Proposal = { kind: "fact_update", id: ctx.nextId("prop"), key: input.key, value: input.value, reason: input.reason };
  return { output: { proposalId: proposal.id, status: "waiting_for_owner_confirmation", key: input.key }, isError: false, summary: input.key, proposal };
}

function logDecision(ctx: ToolContext, input: z.infer<(typeof TOOL_INPUTS)["log_decision"]>): ToolOutcome {
  const sim = input.simulationId ? ctx.sims.find((s) => s.id === input.simulationId) : undefined;
  if (!input.simulationId) return err("a decision needs the simulation it is based on: run_simulation first, then pass its simulationId");
  if (!sim) return err(`no simulation "${input.simulationId}" in this conversation`);
  const proposal: Proposal = { kind: "decision", id: ctx.nextId("prop"), title: input.title, note: input.note ?? "", simulationId: sim.id, simulationName: sim.name };
  return { output: { proposalId: proposal.id, status: "waiting_for_owner_confirmation" }, isError: false, summary: input.title, proposal };
}

/** Validate and run one tool call. Never throws: errors go back to the model as tool errors. */
export async function executeTool(ctx: ToolContext, name: string, rawInput: unknown): Promise<ToolOutcome> {
  if (!(name in TOOL_INPUTS)) return err(`unknown tool ${name}`);
  const parsed = TOOL_INPUTS[name as ToolName].safeParse(rawInput ?? {});
  if (!parsed.success) return err(`invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, name);
  try {
    switch (name as ToolName) {
      case "get_profile":
        return await getProfile(ctx);
      case "run_simulation":
        return await runSimulation(ctx, parsed.data as z.infer<(typeof TOOL_INPUTS)["run_simulation"]>);
      case "get_result":
        return await getResult(ctx, parsed.data as { simulationId: string });
      case "compare_simulations":
        return await compareSims(ctx, parsed.data as { simulationIds: string[] });
      case "scan_ideas":
        return await scanIdeas(ctx);
      case "list_decisions":
        return await listDecisions(ctx);
      case "get_sales_insights":
        return await salesInsights(ctx);
      case "propose_fact_update":
        return await proposeFact(ctx, parsed.data as z.infer<(typeof TOOL_INPUTS)["propose_fact_update"]>);
      case "log_decision":
        return logDecision(ctx, parsed.data as z.infer<(typeof TOOL_INPUTS)["log_decision"]>);
    }
  } catch {
    return err("tool failed", name);
  }
}
