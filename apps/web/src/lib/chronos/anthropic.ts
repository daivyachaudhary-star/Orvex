import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatModel, ModelTurn } from "./types";

/** Cheap and fast by default. Override with CHRONOS_MODEL (e.g. claude-sonnet-5-5) without code changes. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

function toMessages(turns: ModelTurn[]): Anthropic.MessageParam[] {
  return turns.map((t): Anthropic.MessageParam => {
    if (t.role === "user") return { role: "user", content: t.text };
    if (t.role === "tool")
      return {
        role: "user",
        content: t.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: JSON.stringify(r.output), ...(r.isError ? { is_error: true } : {}) })),
      };
    // Replay the model's own content unchanged (it can hold thinking blocks), else rebuild it.
    if (t.raw) return { role: "assistant", content: t.raw as Anthropic.ContentBlockParam[] };
    const content: Anthropic.ContentBlockParam[] = [];
    if (t.text) content.push({ type: "text", text: t.text });
    for (const c of t.toolCalls) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.input as Record<string, unknown> });
    return { role: "assistant", content };
  });
}

/** Claude through the official SDK. The key comes only from the ANTHROPIC_API_KEY environment variable. */
export function anthropicModel(model = process.env.CHRONOS_MODEL || DEFAULT_ANTHROPIC_MODEL): ChatModel {
  const client = new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return {
    kind: "llm",
    label: `anthropic:${model}`,
    async reply({ system, turns, tools }) {
      const res = await client.messages.create({
        model,
        max_tokens: 8000,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema })),
        messages: toMessages(turns),
      });
      const text = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      const toolCalls = res.content
        .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
        .map((b) => ({ id: b.id, name: b.name, input: b.input }));
      const stop = res.stop_reason === "refusal" ? "refusal" : res.stop_reason === "max_tokens" ? "max_tokens" : toolCalls.length ? "tool_use" : "end";
      return { text, toolCalls, stop, raw: res.content };
    },
  };
}
