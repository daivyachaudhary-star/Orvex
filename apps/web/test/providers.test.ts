import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { chronosProvider } from "../src/lib/chronos/model";
import { groqModel, toOpenAiMessages } from "../src/lib/chronos/groq";
import { draftHref, parseDraftParam } from "../src/lib/simulate/draft-url";

describe("provider switch", () => {
  it("is built-in with no keys, and never picks Groq just because a key exists", () => {
    expect(chronosProvider({})).toBe("builtin");
    expect(chronosProvider({ GROQ_API_KEY: "x" })).toBe("builtin");
    expect(chronosProvider({ CHRONOS_PROVIDER: "groq", GROQ_API_KEY: "x" })).toBe("groq");
    expect(chronosProvider({ CHRONOS_PROVIDER: "groq" })).toBe("builtin");
    expect(chronosProvider({ ANTHROPIC_API_KEY: "x" })).toBe("anthropic");
    expect(chronosProvider({ ANTHROPIC_API_KEY: "x", CHRONOS_PROVIDER: "demo" })).toBe("builtin");
    expect(chronosProvider({ ANTHROPIC_API_KEY: "x", CHRONOS_PROVIDER: "builtin" })).toBe("builtin");
  });
});

describe("Groq adapter", () => {
  it("maps tool calls and results to the OpenAI format", () => {
    const msgs = toOpenAiMessages("sys", [
      { role: "user", text: "hi" },
      { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "get_profile", input: {} }] },
      { role: "tool", results: [{ id: "c1", name: "get_profile", output: { a: 1 } }] },
    ]);
    expect(msgs).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hi" },
      { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "get_profile", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "c1", content: '{"a":1}' },
    ]);
  });

  it("reads tool calls back, keeps the key server-side, and fails loudly on a rate limit", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const ok = vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-key");
      return new Response(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "t1", function: { name: "run_simulation", arguments: '{"name":"x","preset":"p"}' } }] } }] }));
    });
    const r = await groqModel("m", ok as unknown as typeof fetch).reply({ system: "s", turns: [{ role: "user", text: "q" }], tools: [], lang: "en" });
    expect(r).toEqual({ text: "", toolCalls: [{ id: "t1", name: "run_simulation", input: { name: "x", preset: "p" } }], stop: "tool_use" });
    const limited = vi.fn(async () => new Response("slow down", { status: 429 }));
    await expect(groqModel("m", limited as unknown as typeof fetch).reply({ system: "s", turns: [{ role: "user", text: "q" }], tools: [], lang: "en" })).rejects.toThrow("429");
    delete process.env.GROQ_API_KEY;
  });
});

describe("draft links", () => {
  it("round-trips a change and refuses anything else", () => {
    const href = draftHref({ kind: "price", changes: [{ kind: "set_price", percent: 5, scope: "all", sharePercent: 50 }] }, "Raise 5%");
    const raw = decodeURIComponent(href.split("draft=")[1]!);
    expect(parseDraftParam(raw)).toEqual({ draft: { kind: "price", changes: [{ kind: "set_price", percent: 5, scope: "all", sharePercent: 50 }] }, name: "Raise 5%" });
    expect(parseDraftParam("not json")).toBeNull();
    expect(parseDraftParam(JSON.stringify({ kind: "price", changes: [{ kind: "set_price", percent: 90, scope: "all", sharePercent: 50 }] }))).toBeNull();
    expect(parseDraftParam(JSON.stringify({ kind: "hours", changes: [{ kind: "set_price", percent: 5, scope: "all", sharePercent: 50 }] }))).toBeNull();
  });
});
