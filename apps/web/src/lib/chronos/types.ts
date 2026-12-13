/**
 * CHRONOS: provider-neutral message types. Any LLM provider is an adapter that speaks these;
 * the agent loop, the tools and the number guard never see a provider's own format.
 */
import type { Lang } from "@/i18n";
import type { ScenarioDraft } from "../simulate/scenario";

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResult {
  id: string;
  name: string;
  output: unknown;
  isError?: boolean;
}

export type ModelTurn =
  | { role: "user"; text: string }
  /** `raw` is the provider's own content (e.g. thinking blocks), replayed unchanged within a turn. */
  | { role: "assistant"; text: string; toolCalls: ToolCall[]; raw?: unknown }
  | { role: "tool"; results: ToolResult[] };

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the input. */
  inputSchema: Record<string, unknown>;
}

export interface ModelReply {
  text: string;
  toolCalls: ToolCall[];
  stop: "end" | "tool_use" | "refusal" | "max_tokens";
  raw?: unknown;
  /** Short follow-up questions to offer as buttons. The built-in model sets them. */
  followUps?: string[];
}

export interface ChatModel {
  /** "builtin" = CHRONOS's own word lists and templates: no API key, no cost. "llm" = a real model. */
  kind: "builtin" | "llm";
  /** Shown in the UI, e.g. "anthropic:claude-haiku-5-5". */
  label: string;
  reply(req: { system: string; turns: ModelTurn[]; tools: ToolSpec[]; lang: Lang }): Promise<ModelReply>;
}

/** A simulation run in this conversation. The engine is deterministic (fixed seed), so the draft is enough to re-run it. */
export interface SimRef {
  id: string;
  name: string;
  draft: ScenarioDraft;
}

/** One earlier message of the conversation, as the browser keeps it. */
export interface PastTurn {
  role: "user" | "assistant";
  text: string;
  /** Numbers that came from tool results in that turn; still citable later. */
  allowed?: number[];
}

export interface ChatState {
  turns: PastTurn[];
  sims: SimRef[];
}

/** Something CHRONOS wants to change. Nothing happens until the owner confirms it in the app. */
export type Proposal =
  | { kind: "fact_update"; id: string; key: string; value: unknown; reason: string }
  | { kind: "decision"; id: string; title: string; note: string; simulationId: string | null; simulationName: string | null };

export interface TraceEntry {
  tool: string;
  ok: boolean;
  /** Short, human-readable: e.g. the simulation's name. */
  summary: string;
}

export interface SourcesUsed {
  profile: { user_provided: number; default: number; verified: number } | null;
  /** Labels (translation keys) of assumptions that were platform defaults in the simulations used. */
  assumedInSims: string[];
  simulations: Array<{ id: string; name: string }>;
}

/**
 * A chart for the answer: the same change at a row of sizes, every point straight from the engine (never from
 * the model's text). Weekly profit change against today, p10 to p90 with the most likely in between.
 * x is the price change in percent. The kind leaves room for other axes later.
 */
export interface ChronosChart {
  kind: "price";
  /** price only. */
  scope?: "all" | "part";
  sharePercent?: number;
  currency: string;
  /** Where today sits on x; null when the day is closed today. */
  today: number | null;
  points: Array<{ x: number; p10: number; p50: number; p90: number }>;
  /** The changes this answer is about, marked on the chart. */
  discussed: Array<{ x: number; simulationId: string; name: string }>;
}

/**
 * "What happens", drawn: weekly operating profit today (the engine's baseline, most likely) and after the
 * change (baseline + the simulated change: most likely, and p10 to p90). Same engine run as the answer's numbers.
 */
export interface OutcomeChart {
  simulationId: string;
  name: string;
  currency: string;
  /** Weekly operating profit today, most likely. */
  today: number;
  /** Simulated change in weekly operating profit. */
  p10: number;
  p50: number;
  p90: number;
  /** Share of simulated weeks where profit was higher, 0–1. */
  chanceUp: number;
}

export interface NumberFlag {
  start: number;
  end: number;
  text: string;
}

export type ChronosReply =
  | {
      ok: true;
      text: string;
      /** Numbers the guard could not find in any tool result. Marked in the UI. */
      flags: NumberFlag[];
      /** True when the first draft had invented numbers and the model rewrote it. */
      revised: boolean;
      trace: TraceEntry[];
      proposals: Proposal[];
      sims: SimRef[];
      sources: SourcesUsed;
      allowed: number[];
      mode: "builtin" | "llm";
      model: string;
      /** Set when the built-in model answered instead of the AI: it failed or was slow, or today's AI questions are used up. */
      fallback?: "failed" | "limit";
      followUps: string[];
      /** Set when the answer is about a price change. */
      chart: ChronosChart | null;
      /** Set when the answer is about one simulation: the spread of its simulated weeks. */
      outcome: OutcomeChart | null;
    }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "empty" | "too_long" | "provider_failed" | "refused" | "daily_limit" };
