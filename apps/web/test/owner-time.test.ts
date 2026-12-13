import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { runChronos } from "../src/lib/chronos/agent";
import { builtinModel } from "../src/lib/chronos/builtin";
import { geminiModel, toGeminiContents } from "../src/lib/chronos/gemini";
import { chronosProvider } from "../src/lib/chronos/model";
import { resetUsage } from "../src/lib/chronos/limit";
import { runScenario } from "../src/lib/simulate/run";
import { presetsFor } from "../src/lib/simulate/scenario";
import { draftHref, parseDraftParam } from "../src/lib/simulate/draft-url";
import type { ChatState } from "../src/lib/chronos/types";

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
const QUESTION = "what f i hire another emloy so i dont have to stay in the shop as much";
const empty: ChatState = { turns: [], sims: [] };

beforeEach(async () => {
  resetMemoryStore();
  resetUsage();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
});

describe("owner's own time on the owner's profile", () => {
  it("weekday afternoons with a hire: 20 hours back, cash cost of 20 staff hours, break-even at the staff hour cost", async () => {
    const run = await runScenario(memoryStore, { kind: "owner", changes: [{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }] }, "hire");
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    const o = run.result.detail.owner!;
    expect(o.hoursFreed).toBe(20);
    expect(o.cashChangeLikely).toBe(-300);
    expect(o.breakEvenHourValue).toBe(15);
    expect(o.hourValueSource).toBe("default");
    expect(run.result.delta.revenue!.p50).toBe(0);
  });

  it("uses the owner's own hour value once they give it", async () => {
    const biz = (await memoryStore.getMyBusiness())!;
    await memoryStore.recordFacts(biz.id, [{ key: "owner_hour_value", value: 25, unit: "EUR/hour", source: "user_provided", asOf: "2026-12-11" }]);
    const run = await runScenario(memoryStore, { kind: "owner", changes: [{ kind: "owner_off", days: ["mon"], fromHour: 14, toHour: 18, cover: "hire" }] }, "hire");
    if (!run.ok) throw new Error(run.error);
    expect(run.result.detail.owner!.hourValueSource).toBe("user_provided");
    expect(run.result.delta.ownerTimeValue!.p50).toBe(100);
    expect(run.result.delta.profitWithOwnerTime!.p50).toBe(40);
  });

  it("offers it as a ready-made idea and survives a draft link", () => {
    const week = [
      ...(["mon", "tue", "wed", "thu", "fri"] as const).map((day) => ({ day, closed: false as const, open: 8, close: 18, staff: 2 })),
      { day: "sat" as const, closed: true as const },
      { day: "sun" as const, closed: true as const },
    ];
    const p = presetsFor(week).find((x) => x.id === "ownerAfternoonsHire")!;
    expect(p.changes).toEqual([{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }]);
    const raw = decodeURIComponent(draftHref({ kind: "owner", changes: p.changes }, "x").split("draft=")[1]!);
    expect(parseDraftParam(raw)?.draft.kind).toBe("owner");
    expect(parseDraftParam(JSON.stringify({ kind: "staffing", changes: p.changes }))).toBeNull();
  });
});

describe("CHRONOS answers the hiring question", () => {
  it("built-in mode: hours back, cash cost, break-even, and asks for the owner's own hour value", async () => {
    const r = await runChronos({ store: memoryStore, model: builtinModel(), lang: "en", state: empty, message: QUESTION, today: "2026-12-11" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.flags).toEqual([]);
    expect(r.trace.map((x) => x.tool)).toEqual(["get_profile", "run_simulation"]);
    expect(r.sims[0]!.draft.kind).toBe("owner");
    expect(r.text).toContain("You get 20 hours a week back.");
    expect(r.text).toContain("more than 15 EUR");
    expect(r.text).toContain("my time is worth X an hour");
    expect(r.sources.assumedInSims).toContain("ownerHourValue");
  });

  it("built-in mode in Estonian and Russian, with no unchecked numbers", async () => {
    for (const [lang, q] of [
      ["et", "mis siis, kui palkan veel ühe töötaja, et ma ise ei peaks nii palju poes olema"],
      ["ru", "что если нанять ещё одного сотрудника, чтобы мне не надо было всё время быть в кафе"],
    ] as const) {
      const r = await runChronos({ store: memoryStore, model: builtinModel(), lang, state: empty, message: q, today: "2026-12-11" });
      expect(r.ok && r.flags, lang).toEqual([]);
      expect(r.ok && r.sims[0]!.draft.kind, lang).toBe("owner");
    }
  });

  it("built-in mode answers \"I have 2 employees, what if I fire one\" with checked numbers", async () => {
    const r = await runChronos({ store: memoryStore, model: builtinModel(), lang: "en", state: empty, message: "right now i have 2 emplys, what if i fire one of them", today: "2026-12-11" });
    expect(r.ok && r.flags).toEqual([]);
    expect(r.ok && r.sims[0]!.draft.changes.every((c) => c.kind === "set_staff" && c.staff === 1)).toBe(true);
  });

  it("built-in mode turns \"my time is worth 25 an hour\" into a profile proposal", async () => {
    const r = await runChronos({ store: memoryStore, model: builtinModel(), lang: "en", state: empty, message: "my time is worth 25 an hour", today: "2026-12-11" });
    expect(r.ok && r.proposals).toEqual([expect.objectContaining({ kind: "fact_update", key: "owner_hour_value", value: 25 })]);
  });
});

describe("Gemini", () => {
  it("is chosen only when asked for, and only with a key", () => {
    expect(chronosProvider({ GEMINI_API_KEY: "x" })).toBe("builtin");
    expect(chronosProvider({ CHRONOS_PROVIDER: "gemini" })).toBe("builtin");
    expect(chronosProvider({ CHRONOS_PROVIDER: "Gemini", GEMINI_API_KEY: "x" })).toBe("gemini");
    expect(chronosProvider({ CHRONOS_PROVIDER: "gemini", GEMINI_API_KEY: "x", ANTHROPIC_API_KEY: "y" })).toBe("gemini");
  });

  it("replays the model's own parts (thought signatures) and sends tool results as functionResponse", () => {
    const raw = [{ functionCall: { id: "fc1", name: "get_profile", args: {} }, thoughtSignature: "sig" }];
    expect(
      toGeminiContents([
        { role: "user", text: "hi" },
        { role: "assistant", text: "", toolCalls: [{ id: "fc1", name: "get_profile", input: {} }], raw },
        { role: "tool", results: [{ id: "fc1", name: "get_profile", output: { a: 1 } }, { id: "gemini_x_1", name: "get_result", output: "no", isError: true }] },
        { role: "user", text: "[App note] more" },
        { role: "assistant", text: "earlier answer", toolCalls: [] },
      ]),
    ).toEqual([
      { role: "user", parts: [{ text: "hi" }] },
      { role: "model", parts: raw },
      { role: "user", parts: [{ functionResponse: { id: "fc1", name: "get_profile", response: { result: { a: 1 } } } }, { functionResponse: { name: "get_result", response: { error: "no" } } }, { text: "[App note] more" }] },
      { role: "model", parts: [{ text: "earlier answer" }] },
    ]);
  });

  it("answers the hiring question end to end through the agent loop, with the key only in a header", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const bodies: any[] = [];
    let step = 0;
    const fake = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
      expect(url).not.toContain("test-key");
      expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      expect(body.tools[0].functionDeclarations.map((d: any) => d.name)).toContain("run_simulation");
      step++;
      const reply = (parts: unknown[], finishReason = "STOP") => new Response(JSON.stringify({ candidates: [{ finishReason, content: { role: "model", parts } }] }));
      if (step === 1) return reply([{ functionCall: { name: "get_profile", args: {} }, thoughtSignature: "s1" }]);
      if (step === 2)
        return reply([
          { text: "thinking", thought: true },
          { functionCall: { name: "run_simulation", args: { name: "Hire for weekday afternoons", changes: [{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }] } }, thoughtSignature: "s2" },
        ]);
      // Every number below comes from the run: 20 hours, −300 a week, break-even 15 an hour.
      return reply([{ text: "Simulated: you get 20 hours a week back. It costs about −300 EUR a week in cash, so it's worth it only if an hour of your time is worth more than 15 EUR to you. That value is our guess: what is an hour of your time worth to you?" }]);
    });
    const r = await runChronos({ store: memoryStore, model: geminiModel("gemini-test", fake as unknown as typeof fetch), lang: "en", state: empty, message: QUESTION, today: "2026-12-11" });
    delete process.env.GEMINI_API_KEY;
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mode).toBe("llm");
    expect(r.model).toBe("gemini:gemini-test");
    expect(r.flags).toEqual([]);
    expect(r.revised).toBe(false);
    expect(r.text).not.toContain("thinking");
    expect(r.sims[0]!.draft).toEqual({ kind: "owner", changes: [{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }] });
    // The third request replays the second reply's parts with their signature, then the tool result.
    const third = bodies[2].contents;
    expect(third.at(-2)).toEqual({ role: "model", parts: [{ text: "thinking", thought: true }, expect.objectContaining({ thoughtSignature: "s2" })] });
    const result = third.at(-1).parts[0].functionResponse.response.result;
    expect(result.ownerTime).toMatchObject({ hoursBackPerWeek: 20, breakEvenHourValue: 15 });
    expect(result.weeklyProfitChange.p50).toBe(-300);
  });

  it("fails loudly on the free tier's rate limit and treats a block as a refusal", async () => {
    process.env.GEMINI_API_KEY = "k";
    const limited = vi.fn(async () => new Response("quota", { status: 429 }));
    await expect(geminiModel("m", limited as unknown as typeof fetch).reply({ system: "s", turns: [{ role: "user", text: "q" }], tools: [], lang: "en" })).rejects.toThrow("429");
    const blocked = vi.fn(async () => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } })));
    expect((await geminiModel("m", blocked as unknown as typeof fetch).reply({ system: "s", turns: [{ role: "user", text: "q" }], tools: [], lang: "en" })).stop).toBe("refusal");
    delete process.env.GEMINI_API_KEY;
  });

  it("asks for low thinking, and asks again without it if the model refuses that setting", async () => {
    process.env.GEMINI_API_KEY = "k";
    const bodies: any[] = [];
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      bodies.push(b);
      if (b.generationConfig.thinkingConfig) return new Response("thinkingLevel is not supported", { status: 400 });
      return new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }] }));
    });
    const r = await geminiModel("m", f as unknown as typeof fetch).reply({ system: "s", turns: [{ role: "user", text: "q" }], tools: [], lang: "en" });
    expect(r.text).toBe("ok");
    expect(bodies[0].generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
    expect(bodies[1].generationConfig.thinkingConfig).toBeUndefined();
    delete process.env.GEMINI_API_KEY;
  });
});
