/**
 * The CHRONOS loop: model ↔ tools until the model answers, then the number guard.
 * Provider-neutral: works the same with the scripted demo model and with a real LLM.
 */
import type { Lang } from "@/i18n";
import type { Store } from "../store/types";
import { checkNumbers, collectNumbers, extractNumbers } from "./guard";
import { revisePrompt, systemPrompt } from "./prompt";
import { takeQuestion } from "./limit";
import { buildChart } from "./chart";
import { executeTool, toolSpecs, type ToolContext } from "./tools";
import type { OutcomeChart, ChatModel, ChatState, ChronosReply, ModelTurn, Proposal, SimRef, SourcesUsed, ToolResult, TraceEntry } from "./types";

export const MAX_MESSAGE_CHARS = 2000;
/** Model calls per owner message, tool rounds and the one rewrite included. */
const MAX_STEPS = 8;
/** Earlier messages sent along. Older ones are dropped; simulations stay reachable by id. */
const HISTORY_TURNS = 12;

export interface RunArgs {
  store: Store;
  model: ChatModel;
  lang: Lang;
  state: ChatState;
  message: string;
  today: string;
  /** Paid-model questions per business per day. */
  dailyLimit?: number;
  /**
   * Answers instead when the real model fails (error, bad key, rate limit, timeout). The owner always gets an
   * answer: a failing AI provider must never leave CHRONOS silent. Normally the built-in model.
   */
  fallback?: ChatModel;
  /** Total time a real model may take for one owner message, all tool rounds included. */
  budgetMs?: number;
}

/** Thrown inside the loop when the real model fails, so the question can be answered again by the fallback. */
class ProviderFailed extends Error {}

/** Leaves room under Vercel's 60 s function limit for the built-in answer after a slow or failed AI. */
export const LLM_BUDGET_MS = 40_000;

export async function runChronos({ store, model, lang, state, message, today, dailyLimit, fallback, budgetMs = LLM_BUDGET_MS }: RunArgs): Promise<ChronosReply> {
  const text = (message ?? "").trim();
  if (!text) return { ok: false, error: "empty" };
  if (text.length > MAX_MESSAGE_CHARS) return { ok: false, error: "too_long" };
  if (!(await store.getUser())) return { ok: false, error: "signed_out" };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false, error: "no_business" };
  if (biz.economicModel !== "capacity_service") return { ok: false, error: "not_cafe" };
  const currency = biz.currency;
  if (model.kind === "llm" && !takeQuestion(biz.id, today, dailyLimit)) {
    // Out of AI questions today: the built-in model is free, so answer with it instead of refusing.
    if (!fallback) return { ok: false, error: "daily_limit" };
    const r = await backup(fallback);
    return r.ok ? { ...r, fallback: "limit" } : r;
  }
  try {
    return await answer(model, model.kind === "llm");
  } catch (e) {
    if (!(e instanceof ProviderFailed)) throw e;
    console.error(`[chronos] ${model.label} failed (${e.message}); answering in built-in mode`);
    if (!fallback) return { ok: false, error: "provider_failed" };
    const r = await backup(fallback);
    return r.ok ? { ...r, fallback: "failed" } : r;
  }

  async function backup(m: ChatModel): Promise<ChronosReply> {
    try {
      return await answer(m, false);
    } catch (e) {
      if (e instanceof ProviderFailed) return { ok: false, error: "provider_failed" };
      throw e;
    }
  }

  async function answer(model: ChatModel, timed: boolean): Promise<ChronosReply> {
  const deadline = Date.now() + budgetMs;

  const sims: SimRef[] = [...(state.sims ?? [])].slice(-20);
  let propSeq = 0;
  const ctx: ToolContext = {
    store,
    currency,
    today,
    sims,
    nextId: (prefix) => (prefix === "sim" ? `sim_${sims.length + 1}` : `prop_${Date.now().toString(36)}_${propSeq++}`),
  };

  // What the answer may cite: tool inputs and outputs of this turn, earlier turns' tool numbers, and the owner's own words.
  const allowedThisTurn = new Set<number>();
  const allowed = new Set<number>();
  for (const t of state.turns ?? []) {
    if (t.role === "user") for (const n of extractNumbers(t.text, lang)) allowed.add(n.value);
    for (const n of t.allowed ?? []) if (Number.isFinite(n)) allowed.add(n);
  }
  for (const n of extractNumbers(text, lang)) allowed.add(n.value);

  const turns: ModelTurn[] = (state.turns ?? []).slice(-HISTORY_TURNS).map((t) =>
    t.role === "user" ? { role: "user" as const, text: t.text } : { role: "assistant" as const, text: t.text, toolCalls: [] },
  );
  // A history must start with the owner.
  while (turns[0] && turns[0].role !== "user") turns.shift();
  if (sims.length) {
    const list = sims.map((s) => `${s.id}: ${s.name}`).join("; ");
    turns.push({ role: "user", text: `[App note, not from the owner] Simulations earlier in this conversation: ${list}. Use get_result to see one again.` });
  }
  turns.push({ role: "user", text });

  const system = systemPrompt(lang);
  const tools = toolSpecs();
  const trace: TraceEntry[] = [];
  const proposals: Proposal[] = [];
  const newSims: SimRef[] = [];
  let profile: SourcesUsed["profile"] = null;
  const assumed = new Set<string>();
  const usedSims = new Map<string, string>();
  /** Every simulation this answer ran or looked at, in order: the chart is drawn from these. */
  const touched: SimRef[] = [];
  let outcome: OutcomeChart | null = null;
  const touch = (id: string) => {
    const s = ctx.sims.find((x) => x.id === id);
    if (s && !touched.includes(s)) touched.push(s);
  };
  let revised = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    let reply;
    const left = deadline - Date.now();
    if (timed && left <= 0) throw new ProviderFailed("out of time");
    try {
      reply = timed ? await withTimeout(model.reply({ system, turns, tools, lang }), left) : await model.reply({ system, turns, tools, lang });
    } catch (e) {
      throw new ProviderFailed(e instanceof Error ? e.message : String(e));
    }
    if (reply.stop === "refusal") return { ok: false, error: "refused" };

    if (reply.toolCalls.length > 0) {
      turns.push({ role: "assistant", text: reply.text, toolCalls: reply.toolCalls, raw: reply.raw });
      const results: ToolResult[] = [];
      for (const call of reply.toolCalls) {
        const out = await executeTool(ctx, call.name, call.input);
        trace.push({ tool: call.name, ok: !out.isError, summary: out.summary });
        if (!out.isError) {
          collectNumbers(call.input, allowedThisTurn);
          collectNumbers(out.output, allowedThisTurn);
        }
        if (out.sim) {
          touch(out.sim.id);
          newSims.push(out.sim);
          usedSims.set(out.sim.id, out.sim.name);
        }
        if (call.name === "get_result" && !out.isError) {
          const id = (call.input as { simulationId: string }).simulationId;
          usedSims.set(id, sims.find((s) => s.id === id)?.name ?? id);
          touch(id);
        }
        if (call.name === "compare_simulations" && !out.isError) for (const id of (call.input as { simulationIds: string[] }).simulationIds) touch(id);
        if (out.outcome) outcome = out.outcome;
        if (out.proposal) proposals.push(out.proposal);
        if (out.profileSources) profile = out.profileSources;
        for (const k of out.assumedKeys ?? []) assumed.add(k);
        results.push({ id: call.id, name: call.name, output: out.output, isError: out.isError });
      }
      turns.push({ role: "tool", results });
      continue;
    }

    // Plain text on screen: no Markdown bold, list stars become bullets.
    const answer = reply.text
      .trim()
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/^[ \t]*[*-][ \t]+/gm, "• ");
    const guard = checkNumbers(answer, lang, [...allowed, ...allowedThisTurn]);
    // One rewrite for a real model. The built-in model is written from tool results, so it cannot drift.
    if (!guard.ok && model.kind === "llm" && !revised && step < MAX_STEPS - 1) {
      revised = true;
      turns.push({ role: "assistant", text: answer, toolCalls: [], raw: reply.raw });
      turns.push({ role: "user", text: revisePrompt(guard.flags.map((f) => f.text)) });
      continue;
    }
    let chart = null;
    try {
      chart = await buildChart(store, touched);
    } catch {
      chart = null;
    }
    return {
      ok: true,
      text: answer,
      flags: guard.flags,
      revised,
      trace,
      proposals,
      sims: newSims,
      sources: { profile, assumedInSims: [...assumed], simulations: [...usedSims].map(([id, name]) => ({ id, name })) },
      allowed: [...allowedThisTurn].slice(0, 400),
      mode: model.kind,
      model: model.label,
      followUps: (reply.followUps ?? []).filter((x) => typeof x === "string" && x.trim()).slice(0, 4),
      chart,
      // A comparison or idea scan is about several runs: one run's spread would mislead there.
      outcome: trace.some((x) => x.tool === "compare_simulations" || x.tool === "scan_ideas") ? null : outcome,
    };
  }
  // Never settled on an answer in MAX_STEPS model calls: treat it like any other provider failure.
  throw new ProviderFailed("too many steps");
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}
