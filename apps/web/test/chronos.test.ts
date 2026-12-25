import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { checkNumbers, extractNumbers, isSupported } from "../src/lib/chronos/guard";
import { executeTool, toolSpecs, type ToolContext } from "../src/lib/chronos/tools";
import { runChronos } from "../src/lib/chronos/agent";
import { builtinModel as demoModel } from "../src/lib/chronos/builtin";
import { resetUsage } from "../src/lib/chronos/limit";
import { recordDecision } from "../src/lib/decisions/record";
import type { ChatModel, ChatState, ModelReply, ModelTurn, SimRef } from "../src/lib/chronos/types";

const answers = {
  businessName: "Kohvik Lumi",
  region: "EE",
  city: "Tallinn",
  openingHours: { weekday: { open: 8, close: 18 }, saturday: { open: 9, close: 17 }, sunday: "closed" },
  customersPerDay: { weekday: 120, weekend: 140 },
  avgSpendGross: 8.5,
  revenueMonthlyGross: null,
  staffOnShift: { weekday: 2, weekend: 2 },
  staffHourlyCost: 15,
  fixedCostsMonthly: null,
  foodCostPercent: null,
  goals: [],
};

beforeEach(async () => {
  resetMemoryStore();
  resetUsage();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
});

const empty: ChatState = { turns: [], sims: [] };
const ask = (model: ChatModel, message: string, state: ChatState = empty, lang: "en" | "et" | "ru" = "en") =>
  runChronos({ store: memoryStore, model, lang, state, message, today: "2026-12-11" });

function ctx(sims: SimRef[] = []): ToolContext {
  let n = 0;
  return { store: memoryStore, currency: "EUR", today: "2026-12-11", sims, nextId: (p) => (p === "sim" ? `sim_${sims.length + 1}` : `prop_${n++}`) };
}

/** A fake LLM that plays back scripted replies and records what it was sent. */
function scripted(replies: Array<ModelReply | ((turns: ModelTurn[]) => ModelReply)>): ChatModel & { seen: ModelTurn[][] } {
  const seen: ModelTurn[][] = [];
  let i = 0;
  return {
    kind: "llm",
    label: "fake",
    seen,
    async reply({ turns }) {
      seen.push(structuredClone(turns));
      const r = replies[Math.min(i++, replies.length - 1)]!;
      return typeof r === "function" ? r(turns) : r;
    },
  };
}
const text = (t: string): ModelReply => ({ text: t, toolCalls: [], stop: "end" });
const tool = (name: string, input: unknown): ModelReply => ({ text: "", toolCalls: [{ id: `t_${name}`, name, input }], stop: "tool_use" });

describe("number guard", () => {
  it("reads numbers the way each language writes them", () => {
    expect(extractNumbers("Profit changes by €1,234.50 or 12%", "en").map((n) => n.value)).toEqual([1234.5, 12]);
    expect(extractNumbers("Kasum muutub 1 234,5 € võrra, 12%", "et").map((n) => n.value)).toEqual([1234.5, 12]);
    expect(extractNumbers("Прибыль: 1 234,5 €; 8, 9 и 10", "ru").map((n) => n.value)).toEqual([1234.5, 8, 9, 10]);
  });

  it("skips list markers and digits inside words like p10", () => {
    expect(extractNumbers("1. First\n2) Second p10 and p90 and 42", "en").map((n) => n.value)).toEqual([42]);
  });

  it("accepts rounding, dropped signs and shares written as percent", () => {
    expect(isSupported(120, [119.62])).toBe(true);
    expect(isSupported(300, [-300.4])).toBe(true);
    expect(isSupported(81, [0.812])).toBe(true);
    expect(isSupported(8.5, [8.5])).toBe(true);
    expect(isSupported(7, [-7.29])).toBe(true); // small amounts are shown as whole euros too
    expect(isSupported(8, [-7.29])).toBe(false);
    expect(isSupported(0, [])).toBe(true);
  });

  it("rejects numbers that are not in the tool results", () => {
    expect(isSupported(150, [120, 0.812])).toBe(false);
    const r = checkNumbers("You would gain €4,321 a week, roughly 120 customers.", "en", [120]);
    expect(r.ok).toBe(false);
    expect(r.flags.map((f) => f.text)).toEqual(["4,321"]);
  });
});

describe("tools", () => {
  it("describes every tool with JSON schemas", () => {
    const specs = toolSpecs();
    expect(specs.map((s) => s.name)).toEqual(["get_profile", "run_simulation", "compare_simulations", "scan_ideas", "list_decisions", "get_sales_insights", "get_result", "propose_fact_update", "log_decision"]);
    for (const s of specs) expect(s.inputSchema.type).toBe("object");
  });

  it("reads the profile with sources and presets", async () => {
    const out = await executeTool(ctx(), "get_profile", {});
    expect(out.isError).toBe(false);
    expect(out.profileSources!.user_provided).toBeGreaterThan(0);
    expect(out.profileSources!.default).toBeGreaterThan(0);
    const o = out.output as any;
    expect(o.presets.map((p: any) => p.id)).toContain("staffAfternoonMinusOne");
    // The 24-hour day shape is not handed to the model.
    expect(o.facts.find((f: any) => f.key === "demand_day_shape").value).toBeTypeOf("string");
  });

  it("runs a preset and a custom change through the engine, labelled simulated", async () => {
    const c = ctx();
    const a = await executeTool(c, "run_simulation", { name: "Fewer staff", preset: "staffAfternoonMinusOne" });
    expect(a.isError).toBe(false);
    expect((a.output as any).source).toBe("simulated");
    expect((a.output as any).weeklyProfitChange.p10).toBeLessThanOrEqual((a.output as any).weeklyProfitChange.p90);
    const b = await executeTool(c, "run_simulation", { name: "Close at 17", changes: [{ kind: "set_hours", days: ["mon", "tue"], closed: false, open: 8, close: 17 }] });
    expect(b.isError).toBe(false);
    expect(c.sims.map((s) => s.id)).toEqual(["sim_1", "sim_2"]);
    const detail = await executeTool(c, "get_result", { simulationId: "sim_1" });
    expect((detail.output as any).metrics.length).toBeGreaterThan(5);
    // Same seed, same inputs: the re-run gives the same headline numbers.
    expect((detail.output as any).metrics.find((m: any) => m.metric === "operatingProfit").change.p50).toBe((a.output as any).weeklyProfitChange.p50);
  });

  it("returns errors to the model instead of throwing", async () => {
    expect((await executeTool(ctx(), "run_simulation", { name: "x", preset: "nope" })).isError).toBe(true);
    expect((await executeTool(ctx(), "run_simulation", { name: "x", changes: [{ kind: "set_staff", days: ["mon"], fromHour: 14, toHour: 12, staff: 1 }] })).isError).toBe(true);
    expect((await executeTool(ctx(), "get_result", { simulationId: "sim_9" })).isError).toBe(true);
    expect((await executeTool(ctx(), "delete_everything", {})).isError).toBe(true);
    expect((await executeTool(ctx(), "log_decision", { title: "x", simulationId: "sim_9" })).isError).toBe(true);
  });

  it("a confirmed decision goes into the Part 4 decision log with its simulation pinned", async () => {
    expect((await executeTool(ctx(), "log_decision", { title: "No simulation" })).isError).toBe(true);
    const sims: SimRef[] = [];
    const run = await executeTool(ctx(sims), "run_simulation", { name: "Close earlier", preset: "hoursCloseEarlier" });
    expect(run.isError).toBe(false);
    const prop = await executeTool(ctx(sims), "log_decision", { title: "Close at 17 on weekdays", simulationId: sims[0]!.id });
    expect(prop.proposal).toMatchObject({ kind: "decision", simulationId: sims[0]!.id });
    const biz = (await memoryStore.getMyBusiness())!;
    expect(await memoryStore.listDecisions(biz.id)).toHaveLength(0);
    // What the confirm action does with the owner's yes:
    const saved = await recordDecision(memoryStore, sims[0]!.draft, sims[0]!.name, { title: "Close at 17 on weekdays", startsOn: "2026-12-11", checkInDays: 30 }, "2026-12-11");
    expect(saved.ok).toBe(true);
    const [d] = await memoryStore.listDecisions(biz.id);
    expect(d).toMatchObject({ title: "Close at 17 on weekdays", kind: "hours", checkInOn: "2027-01-10" });
  });

  it("only proposes profile changes; nothing is saved until the owner confirms", async () => {
    const biz = (await memoryStore.getMyBusiness())!;
    const before = await memoryStore.currentFacts(biz.id);
    const ok = await executeTool(ctx(), "propose_fact_update", { key: "staff_hourly_cost", value: 16, reason: "owner said 16" });
    expect(ok.proposal).toMatchObject({ kind: "fact_update", key: "staff_hourly_cost", value: 16 });
    expect(await memoryStore.currentFacts(biz.id)).toEqual(before);
    expect((await executeTool(ctx(), "propose_fact_update", { key: "staff_hourly_cost", value: -3, reason: "x" })).isError).toBe(true);
    expect((await executeTool(ctx(), "propose_fact_update", { key: "made_up_key", value: 1, reason: "x" })).isError).toBe(true);
  });
});

describe("CHRONOS with the built-in model (no AI)", () => {
  it.each([
    ["en", "What if I have one fewer person on weekday afternoons?"],
    ["et", "Mis juhtub, kui tööpäeva pärastlõunal on üks inimene vähem?"],
    ["ru", "Что будет, если в будни после обеда работать на одного человека меньше?"],
  ] as const)("answers a staffing what-if in %s with only checked numbers", async (lang, q) => {
    const r = await ask(demoModel(), q, empty, lang);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.trace.map((x) => x.tool)).toEqual(["get_profile", "run_simulation"]);
    expect(r.flags).toEqual([]);
    expect(r.sims).toHaveLength(1);
    expect(r.sims[0]!.draft).toMatchObject({ kind: "staffing", changes: [{ days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, staff: 1 }] });
    expect(r.sources.assumedInSims.length).toBeGreaterThan(0);
    expect(r.mode).toBe("builtin");
    expect(r.followUps.length).toBeGreaterThan(0);
  });

  it.each([
    ["en", "Raise prices 10%"],
    ["et", "Tõstame hindu 10%"],
    ["ru", "Поднять цены на 10%"],
  ] as const)("runs a price change in %s", async (lang, q) => {
    const r = await ask(demoModel(), q, empty, lang);
    expect(r.ok && r.sims[0]!.draft).toMatchObject({ kind: "price", changes: [{ kind: "set_price", percent: 10, scope: "all" }] });
    expect(r.ok && r.flags).toEqual([]);
  });

  it("says the day is already closed instead of running a change that does nothing", async () => {
    const r = await ask(demoModel(), "Should I close on Sundays?");
    expect(r.ok && r.sims).toEqual([]);
    expect(r.ok && r.text).toMatch(/already closed/);
    expect(r.ok && r.followUps).toEqual(["Open on Sunday"]);
    const open = await ask(demoModel(), "Open on Sunday");
    expect(open.ok && open.sims[0]!.draft).toMatchObject({ kind: "hours", changes: [{ days: ["sun"], closed: false }] });
  });

  it("explains, compares and logs earlier simulations", async () => {
    const a = await ask(demoModel(), "close an hour earlier on weekdays");
    const b = await ask(demoModel(), "one more person at lunch");
    if (!a.ok || !b.ok) throw new Error("runs failed");
    const state: ChatState = {
      turns: [
        { role: "user", text: "close an hour earlier on weekdays" },
        { role: "assistant", text: a.text, allowed: a.allowed },
        { role: "user", text: "one more person at lunch" },
        { role: "assistant", text: b.text, allowed: b.allowed },
      ],
      sims: [...a.sims, { ...b.sims[0]!, id: "sim_2" }],
    };
    const why = await ask(demoModel(), "Explain why", state);
    expect(why.ok && why.trace.map((x) => x.tool)).toEqual(["get_result"]);
    expect(why.ok && why.flags).toEqual([]);
    const cmp = await ask(demoModel(), "Compare the last two", state);
    expect(cmp.ok && cmp.trace.map((x) => x.tool)).toEqual(["compare_simulations"]);
    expect(cmp.ok && cmp.flags).toEqual([]);
    const dec = await ask(demoModel(), "OK, I decided. Log it.", state);
    expect(dec.ok && dec.proposals[0]).toMatchObject({ kind: "decision", simulationId: "sim_2" });
  });

  it("ranks ready-made ideas with checked numbers", async () => {
    const r = await ask(demoModel(), "What could I improve?");
    expect(r.ok && r.trace.map((x) => x.tool)).toEqual(["scan_ideas"]);
    expect(r.ok && r.flags).toEqual([]);
    expect(r.ok && r.followUps.length).toBeGreaterThan(0);
  });

  it("reads the decision log and the sales tracker, and says when they are empty", async () => {
    const d = await ask(demoModel(), "How did my decisions turn out?");
    expect(d.ok && d.trace.map((x) => x.tool)).toEqual(["list_decisions"]);
    expect(d.ok && d.text).toMatch(/decision log is empty/);
    const s = await ask(demoModel(), "How are my sales?");
    expect(s.ok && s.trace.map((x) => x.tool)).toEqual(["get_sales_insights"]);
    expect(s.ok && s.text).toMatch(/no data yet/);
  });

  it("says what it can't do instead of guessing", async () => {
    const e = await ask(demoModel(), "Analyse my expenses for last month");
    expect(e.ok && e.trace).toEqual([]);
    expect(e.ok && e.text).toMatch(/doesn't store them/);
    const u = await ask(demoModel(), "Should I buy a new espresso machine?");
    expect(u.ok && u.trace.map((x) => x.tool)).toEqual(["get_profile"]);
    expect(u.ok && u.text).toMatch(/Here's what I can do/);
    const p = await ask(demoModel(), "raise prices");
    expect(p.ok && p.text).toMatch(/Add a percent/);
  });

  it("turns an owner's own number into a proposal", async () => {
    const r = await ask(demoModel(), "Actually my staff cost is 16.5 per hour");
    expect(r.ok && r.proposals[0]).toMatchObject({ kind: "fact_update", key: "staff_hourly_cost", value: 16.5 });
  });

  it("lists what is assumed", async () => {
    const r = await ask(demoModel(), "Which of my numbers are assumptions?");
    expect(r.ok && r.trace.map((x) => x.tool)).toEqual(["get_profile"]);
    expect(r.ok && r.sources.profile!.default).toBeGreaterThan(0);
  });
});

describe("CHRONOS loop with a real-model stand-in", () => {
  it("routes tool calls, then has an answer with an invented number rewritten", async () => {
    const m = scripted([
      tool("run_simulation", { name: "Close at 17", changes: [{ kind: "set_hours", days: ["mon", "tue", "wed", "thu", "fri"], closed: false, open: 8, close: 17 }] }),
      text("You will make €98,765 more a week."),
      (turns) => {
        const result = [...turns].reverse().find((t) => t.role === "tool")!;
        const out = (result as any).results[0].output;
        return text(`Simulated: profit change of about ${Math.round(out.weeklyProfitChange.p50)} EUR a week, likely value, not a prediction.`);
      },
    ]);
    const r = await ask(m, "What if I close at 17 on weekdays?");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.revised).toBe(true);
    expect(r.flags).toEqual([]);
    expect(r.trace).toEqual([{ tool: "run_simulation", ok: true, summary: "Close at 17" }]);
    // The rewrite request named the invented number.
    const last = m.seen.at(-1)!.at(-1)!;
    expect(last.role === "user" && last.text).toContain("98,765");
  });

  it("marks numbers that survive the rewrite", async () => {
    const r = await ask(scripted([text("Revenue is 55,555 a week."), text("Revenue is 55,555 a week, I'm sure.")]), "How much do I make?");
    expect(r.ok && r.flags.map((f) => f.text)).toEqual(["55,555"]);
  });

  it("lets the owner's own numbers through", async () => {
    const r = await ask(scripted([text("You said 3 people cost 47 an hour.")]), "If 3 people cost 47 an hour, what then?");
    expect(r.ok && r.flags).toEqual([]);
  });

  it("feeds tool errors back to the model", async () => {
    const m = scripted([tool("run_simulation", { name: "x", preset: "nope" }), text("That change didn't work.")]);
    const r = await ask(m, "try something");
    expect(r.ok && r.trace[0]!.ok).toBe(false);
    const toolTurn = m.seen[1]!.at(-1)!;
    expect(toolTurn.role === "tool" && toolTurn.results[0]!.isError).toBe(true);
  });

  it("handles refusals, provider failures and bad input", async () => {
    expect(await ask(scripted([{ text: "", toolCalls: [], stop: "refusal" }]), "hi")).toEqual({ ok: false, error: "refused" });
    const broken: ChatModel = { kind: "llm", label: "x", reply: () => Promise.reject(new Error("down")) };
    expect(await ask(broken, "hi")).toEqual({ ok: false, error: "provider_failed" });
    expect(await ask(demoModel(), "   ")).toEqual({ ok: false, error: "empty" });
    expect(await ask(demoModel(), "x".repeat(2001))).toEqual({ ok: false, error: "too_long" });
    resetMemoryStore();
    expect(await ask(demoModel(), "hi")).toEqual({ ok: false, error: "no_business" });
  });
});

describe("price chart under the answer", () => {
  it.each(["en", "et", "ru"] as const)("comes with a price answer in %s, every point from the engine (built-in model)", async (lang) => {
    const q = { en: "Raise prices 10%", et: "Tõstame hindu 10%", ru: "Поднять цены на 10%" }[lang];
    const r = await ask(demoModel(), q, empty, lang);
    if (!r.ok) throw new Error("no answer");
    const chart = r.chart!;
    expect(chart).not.toBeNull();
    expect(chart.scope).toBe("all");
    expect(chart.currency).toBe("EUR");
    expect(chart.discussed).toEqual([{ x: 10, simulationId: r.sims[0]!.id, name: r.sims[0]!.name }]);
    expect(chart.points.map((p) => p.x)).toEqual([-20, -15, -10, -5, 0, 5, 10, 15, 20]);
    expect(chart.points.find((p) => p.x === 0)).toEqual({ x: 0, p10: 0, p50: 0, p90: 0 });
    for (const p of chart.points) expect(p.p10 <= p.p50 && p.p50 <= p.p90).toBe(true);
    // The marked point is the very run the answer quotes.
    const run = await executeTool(ctx(), "run_simulation", { name: "x", changes: [{ kind: "set_price", percent: 10, scope: "all", sharePercent: 50 }] });
    const d = (run.output as { weeklyProfitChange: { p10: number; p50: number; p90: number } }).weeklyProfitChange;
    const at10 = chart.points.find((p) => p.x === 10)!;
    expect(at10.p50).toBeCloseTo(d.p50, 1);
    expect(at10.p10).toBeCloseTo(d.p10, 1);
    expect(at10.p90).toBeCloseTo(d.p90, 1);
  });

  it("is not there when the answer is not about prices", async () => {
    const r = await ask(demoModel(), "close an hour earlier on weekdays");
    expect(r.ok && r.chart).toBeNull();
    expect(r.ok && r.outcome).not.toBeNull();
    const help = await ask(demoModel(), "help");
    expect(help.ok && help.chart).toBeNull();
  });

  it("widens to a discussed price further out and keeps part-of-menu changes apart", async () => {
    const model = scripted([
      tool("run_simulation", { name: "Drinks +25%", changes: [{ kind: "set_price", percent: 25, scope: "part", sharePercent: 40 }] }),
      text("See the chart below."),
    ]);
    const r = await ask(model, "What if I raise drink prices a lot?");
    if (!r.ok) throw new Error("no answer");
    expect(r.chart).toMatchObject({ scope: "part", sharePercent: 40, discussed: [{ x: 25 }] });
    expect(r.chart!.points.at(0)!.x).toBe(-25);
    expect(r.chart!.points.at(-1)!.x).toBe(25);
  });

  it("marks every price change a comparison is about, with a real model too", async () => {
    const model = scripted([
      tool("run_simulation", { name: "+5%", changes: [{ kind: "set_price", percent: 5, scope: "all", sharePercent: 50 }] }),
      tool("run_simulation", { name: "+10%", changes: [{ kind: "set_price", percent: 10, scope: "all", sharePercent: 50 }] }),
      tool("compare_simulations", { simulationIds: ["sim_1", "sim_2"] }),
      text("Both are simulated; see the chart."),
    ]);
    const r = await ask(model, "Compare raising prices 5% and 10%");
    if (!r.ok) throw new Error("no answer");
    expect(r.mode).toBe("llm");
    expect(r.chart!.discussed.map((d) => d.x)).toEqual([5, 10]);
  });
});

describe("outcome chart: what happens, drawn", () => {
  it.each([
    ["en", "what if i hire another employee"],
    ["et", "Mis juhtub, kui tööpäeva pärastlõunal on üks inimene vähem?"],
    ["ru", "Поднять цены на 10%"],
  ] as const)("comes with every single-simulation answer, from the same run as the text (%s)", async (lang, q) => {
    const r = await ask(demoModel(), q, empty, lang);
    if (!r.ok) throw new Error("no answer");
    const o = r.outcome!;
    expect(o.simulationId).toBe(r.sims[0]!.id);
    const again = await executeTool(ctx([r.sims[0]!]), "get_result", { simulationId: r.sims[0]!.id });
    const profit = (again.output as { metrics: Array<{ metric: string; change: { p10: number; p50: number; p90: number } }> }).metrics.find((m) => m.metric === "operatingProfit")!.change;
    expect([o.p10, o.p50, o.p90]).toEqual([profit.p10, profit.p50, profit.p90]);
    const base = (again.output as { metrics: Array<{ metric: string; today: { p50: number } }> }).metrics.find((m) => m.metric === "operatingProfit")!.today.p50;
    expect(o.today).toBe(base);
    expect(o.chanceUp).toBeGreaterThanOrEqual(0);
    expect(o.chanceUp).toBeLessThanOrEqual(1);
  });

  it("the built-in answer's '8 of 10' is backed by the tool result, so nothing is flagged", async () => {
    for (const lang of ["en", "et", "ru"] as const) {
      const r = await ask(demoModel(), { en: "what if i hire another employee", et: "Tõstame hindu 10%", ru: "Поднять цены на 10%" }[lang], empty, lang);
      expect(r.ok && r.flags).toEqual([]);
    }
  });

  it("is left out of comparisons and idea scans", async () => {
    const ideas = await ask(demoModel(), "What could I improve?");
    expect(ideas.ok && ideas.outcome).toBeNull();
  });
});

describe("cost guard", () => {
  it("stops paid-model questions at the daily limit, but never the free demo", async () => {
    const m = scripted([text("Fine.")]);
    const run = (model: ChatModel) => runChronos({ store: memoryStore, model, lang: "en", state: empty, message: "hi", today: "2026-12-11", dailyLimit: 2 });
    expect((await run(m)).ok).toBe(true);
    expect((await run(m)).ok).toBe(true);
    expect(await run(m)).toEqual({ ok: false, error: "daily_limit" });
    expect((await run(demoModel())).ok).toBe(true);
    expect((await runChronos({ store: memoryStore, model: m, lang: "en", state: empty, message: "hi", today: "2026-12-12", dailyLimit: 2 })).ok).toBe(true);
  });
});

describe("built-in fallback when the AI fails", () => {
  const run = (model: ChatModel, extra: Partial<Parameters<typeof runChronos>[0]> = {}) =>
    runChronos({ store: memoryStore, model, lang: "en", state: empty, message: "What if I close an hour earlier on weekdays?", today: "2026-12-11", fallback: demoModel(), ...extra });

  it("answers in built-in mode when the provider throws", async () => {
    const broken: ChatModel = { kind: "llm", label: "gemini:x", reply: () => Promise.reject(new Error("gemini 403")) };
    const r = await run(broken);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.fallback).toBe("failed");
      expect(r.mode).toBe("builtin");
      expect(r.text.length).toBeGreaterThan(0);
    }
  });

  it("answers in built-in mode when the AI runs out of time", async () => {
    const slow: ChatModel = { kind: "llm", label: "slow", reply: () => new Promise(() => {}) };
    const r = await run(slow, { budgetMs: 50 });
    expect(r.ok && r.fallback).toBe("failed");
  });

  it("answers in built-in mode when the AI keeps calling tools without finishing", async () => {
    const loop: ChatModel = { kind: "llm", label: "loop", reply: async () => ({ text: "", toolCalls: [{ id: `t${Math.random()}`, name: "get_profile", input: {} }], stop: "tool_use" }) };
    const r = await run(loop);
    expect(r.ok && r.fallback).toBe("failed");
  });

  it("answers in built-in mode after today's AI questions are used up", async () => {
    const m = scripted([text("Fine."), text("Fine.")]);
    expect((await run(m, { dailyLimit: 1 })).ok).toBe(true);
    const r = await run(m, { dailyLimit: 1 });
    expect(r.ok && r.mode).toBe("builtin");
    expect(r.ok && r.fallback).toBe("limit");
  });
});

describe("push-back on a result", () => {
  const weekend = "Keep only 1 employee on Saturday";
  it("explains the trade-off instead of running the same change again", async () => {
    const m = demoModel();
    const r1 = await ask(m, weekend);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const state: ChatState = { turns: [{ role: "user", text: weekend }, { role: "assistant", text: r1.text, allowed: r1.allowed }], sims: r1.sims };
    for (const [q, lang, word] of [
      ["but I don't have to pay the other employee, how does my profit go down?", "en", "Wages you no longer pay"],
      ["aga ma ei pea teisele maksma, kuidas mu kasum langeb?", "et", "Palk, mida sa enam ei maksa"],
      ["но мне не нужно платить второму, как так прибыль падает?", "ru", "Зарплата, которую вы больше не платите"],
    ] as const) {
      const r2 = await ask(m, q, state, lang);
      expect(r2.ok).toBe(true);
      if (!r2.ok) continue;
      expect(r2.text).toContain(word);
      expect(r2.text).not.toBe(r1.text);
      expect(r2.flags).toEqual([]);
      expect(r2.sims).toEqual([]);
    }
  });
});
