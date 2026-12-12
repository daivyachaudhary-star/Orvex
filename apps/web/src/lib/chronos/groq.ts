import "server-only";
import type { ChatModel, ModelTurn, ToolCall } from "./types";

/**
 * Groq, through its OpenAI-compatible chat API. Plain fetch: no extra package.
 *
 * For testing only, by the person who owns the key. Groq's free tier is rate-limited, Groq is a
 * US company, and the business profile and simulation results are sent to it. Before real
 * cafés use it: mention it in the Privacy Policy and check Groq's data terms (see LEGAL.md).
 * Used only when CHRONOS_PROVIDER=groq is set explicitly, never just because a key exists.
 */
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const URL = "https://api.groq.com/openai/v1/chat/completions";

type OpenAiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }> }
  | { role: "tool"; tool_call_id: string; content: string };

export function toOpenAiMessages(system: string, turns: ModelTurn[]): OpenAiMessage[] {
  const out: OpenAiMessage[] = [{ role: "system", content: system }];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.text });
    else if (t.role === "tool") for (const r of t.results) out.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.isError ? { error: r.output } : r.output) });
    else
      out.push({
        role: "assistant",
        content: t.text || null,
        ...(t.toolCalls.length ? { tool_calls: t.toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })) } : {}),
      });
  }
  return out;
}

function parseArgs(s: unknown): unknown {
  if (typeof s !== "string") return s ?? {};
  try {
    return JSON.parse(s || "{}");
  } catch {
    // Invalid JSON goes to the tool as-is; its input check returns an error the model can fix.
    return { invalidArguments: s.slice(0, 200) };
  }
}

/** The key comes only from the GROQ_API_KEY environment variable, on the server. */
export function groqModel(model = process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL, fetchImpl: typeof fetch = fetch): ChatModel {
  return {
    kind: "llm",
    label: `groq:${model}`,
    async reply({ system, turns, tools }) {
      const key = process.env.GROQ_API_KEY;
      if (!key) throw new Error("GROQ_API_KEY is not set");
      const res = await fetchImpl(URL, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          max_tokens: 4000,
          temperature: 0.2,
          messages: toOpenAiMessages(system, turns),
          tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } })),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      // 429 = the free tier's rate limit. The agent turns any failure into "try again in a moment".
      if (!res.ok) throw new Error(`groq ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ finish_reason?: string; message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
      };
      const choice = data.choices?.[0];
      const msg = choice?.message ?? {};
      const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) }));
      const stop = choice?.finish_reason === "length" ? "max_tokens" : toolCalls.length ? "tool_use" : "end";
      return { text: (msg.content ?? "").trim(), toolCalls, stop };
    },
  };
}
