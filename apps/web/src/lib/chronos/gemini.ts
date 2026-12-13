import "server-only";
import type { ChatModel, ModelTurn, ToolCall } from "./types";

/**
 * Google Gemini, through the Gemini API's generateContent endpoint. Plain fetch: no extra package.
 *
 * Used only when CHRONOS_PROVIDER=gemini and GEMINI_API_KEY are both set, never just because a key exists.
 * The business profile and simulation results are sent to Google. Google's terms: on the free (unpaid) tier
 * prompts may be used to improve Google's products, except that for developers in the EEA, Switzerland or the
 * UK the paid-tier data terms apply to everything; and an app offered to users in the EEA may use only the
 * paid tier. So: fine for the owner's own testing, turn on billing (paid tier) before real cafés use it.
 * See LEGAL.md.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
/** Gemini 3 thinking level. "low" is fast enough for a chat; override with GEMINI_THINKING. */
const GEMINI_THINKING = process.env.GEMINI_THINKING || "low";
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type Part = {
  text?: string;
  /** Gemini marks its own reasoning text with thought: true. Never shown, but replayed unchanged. */
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: unknown };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};
type Content = { role: "user" | "model"; parts: Part[] };

/**
 * Our turns → Gemini contents. The model's own parts are replayed exactly as received (raw): Gemini 3
 * attaches thought signatures to them and rejects a function-calling history that drops them.
 * Consecutive turns of one role are merged, since Gemini expects user and model to alternate.
 */
export function toGeminiContents(turns: ModelTurn[]): Content[] {
  const out: Content[] = [];
  const push = (role: Content["role"], parts: Part[]) => {
    if (!parts.length) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else out.push({ role, parts: [...parts] });
  };
  for (const t of turns) {
    if (t.role === "user") push("user", [{ text: t.text }]);
    else if (t.role === "tool")
      push(
        "user",
        t.results.map((r) => ({
          functionResponse: { ...(r.id.startsWith("gemini_") ? {} : { id: r.id }), name: r.name, response: r.isError ? { error: r.output } : { result: r.output } },
        })),
      );
    else if (Array.isArray(t.raw)) push("model", t.raw as Part[]);
    else {
      const parts: Part[] = [];
      if (t.text) parts.push({ text: t.text });
      for (const c of t.toolCalls) parts.push({ functionCall: { name: c.name, args: c.input ?? {} } });
      push("model", parts);
    }
  }
  return out;
}

/** The key comes only from the GEMINI_API_KEY environment variable, on the server. */
export function geminiModel(model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL, fetchImpl: typeof fetch = fetch): ChatModel {
  return {
    kind: "llm",
    label: `gemini:${model}`,
    async reply({ system, turns, tools }) {
      const key = process.env.GEMINI_API_KEY;
      if (!key) throw new Error("GEMINI_API_KEY is not set");
      const body = (thinking: boolean) =>
        JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: toGeminiContents(turns),
          // parametersJsonSchema takes plain JSON Schema, as our tools describe themselves.
          tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.inputSchema })) }],
          toolConfig: { functionCallingConfig: { mode: "AUTO" } },
          // Low thinking keeps each round to a few seconds: the numbers come from our tools, not from reasoning.
          generationConfig: { maxOutputTokens: 8000, ...(thinking ? { thinkingConfig: { thinkingLevel: GEMINI_THINKING } } : {}) },
        });
      const call = (thinking: boolean) =>
        fetchImpl(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: body(thinking),
          signal: AbortSignal.timeout(40_000),
        });
      let res = await call(true);
      // A model that doesn't take a thinking level answers 400: ask once more without it.
      if (res.status === 400) {
        const detail = await res.text().catch(() => "");
        if (/thinking/i.test(detail)) res = await call(false);
        else {
          console.error(`[chronos] gemini 400: ${detail.slice(0, 300)}`);
          throw new Error("gemini 400");
        }
      }
      // 429 = the free tier's rate limit, 403 = bad key or region. The agent answers in built-in mode instead.
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        console.error(`[chronos] gemini ${res.status}: ${detail}`);
        throw new Error(`gemini ${res.status}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ finishReason?: string; content?: { parts?: Part[] } }>;
        promptFeedback?: { blockReason?: string };
      };
      if (data.promptFeedback?.blockReason) return { text: "", toolCalls: [], stop: "refusal" };
      const cand = data.candidates?.[0];
      const parts = cand?.content?.parts ?? [];
      const reason = cand?.finishReason ?? "STOP";
      if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(reason)) return { text: "", toolCalls: [], stop: "refusal" };
      const text = parts
        .filter((p) => typeof p.text === "string" && !p.thought)
        .map((p) => p.text)
        .join("")
        .trim();
      const toolCalls: ToolCall[] = parts
        .filter((p) => p.functionCall)
        .map((p, i) => ({ id: p.functionCall!.id || `gemini_${Date.now().toString(36)}_${i}`, name: p.functionCall!.name, input: p.functionCall!.args ?? {} }));
      const stop = reason === "MAX_TOKENS" ? "max_tokens" : toolCalls.length ? "tool_use" : "end";
      return { text, toolCalls, stop, raw: parts };
    },
  };
}
