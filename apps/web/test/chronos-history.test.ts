/** Saved CHRONOS conversations: what is saved, how a reopened chat carries on, and proposal choices. */
import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { runChronos } from "../src/lib/chronos/agent";
import { builtinModel } from "../src/lib/chronos/builtin";
import { resetUsage } from "../src/lib/chronos/limit";
import { loadChat, saveExchange, saveProposalState, stateFrom, titleFrom } from "../src/lib/chronos/history";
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

let biz = "";
beforeEach(async () => {
  resetMemoryStore();
  resetUsage();
  await completeCafeOnboarding(memoryStore, answers, "2026-12-11");
  biz = (await memoryStore.getMyBusiness())!.id;
});

const ask = (message: string, state: ChatState = { turns: [], sims: [] }) =>
  runChronos({ store: memoryStore, model: builtinModel(), lang: "en", state, message, today: "2026-12-11" });

describe("conversation history", () => {
  it("titles a conversation with its first question, on one line and short", () => {
    expect(titleFrom("  What if I\nclose earlier?  ")).toBe("What if I close earlier?");
    const long = titleFrom("a ".repeat(100));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
  });

  it("saves every question with its whole answer, and a reopened chat shows the same", async () => {
    const q1 = "What if I close an hour earlier on weekdays?";
    const r1 = await ask(q1);
    expect(r1.ok).toBe(true);
    const s1 = (await saveExchange(memoryStore, biz, null, q1, r1))!;
    expect(s1.created).toBe(true);
    expect(s1.chat.title).toBe(q1);

    const view = (await loadChat(memoryStore, biz, s1.chat.id))!;
    expect(view.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    const a = view.messages[1]!;
    if (a.role !== "assistant" || !r1.ok) throw new Error("expected an answer");
    // Same text, sources, simulations and charts as the app showed.
    const { ok: _ok, ...shown } = r1;
    expect(a.answer).toEqual(shown);

    // Carry on: the next question is answered from the saved turns and simulations.
    const state = stateFrom(view.messages);
    expect(state.turns.map((t) => t.role)).toEqual(["user", "assistant"]);
    expect(state.sims.length).toBe(r1.sims.length);
    const q2 = "Raise prices 5%";
    const r2 = await ask(q2, state);
    const s2 = (await saveExchange(memoryStore, biz, s1.chat.id, q2, r2))!;
    expect(s2.created).toBe(false);
    expect(s2.chat.id).toBe(s1.chat.id);
    expect((await loadChat(memoryStore, biz, s1.chat.id))!.messages.filter((m) => m.role === "user").map((m) => m.role === "user" && m.text)).toEqual([q1, q2]);
    expect(await memoryStore.listChats(biz)).toHaveLength(1);
  });

  it("saves a question even when it got no answer, but not an empty one", async () => {
    const s = await saveExchange(memoryStore, biz, null, "Why?", { ok: false, error: "provider_failed" });
    expect((await loadChat(memoryStore, biz, s!.chat.id))!.messages.map((m) => m.role)).toEqual(["user", "error"]);
    expect(await saveExchange(memoryStore, biz, null, "   ", { ok: false, error: "empty" })).toBeNull();
  });

  it("starts a new conversation when the old one was deleted", async () => {
    const r = await ask("How are my sales?");
    const s1 = (await saveExchange(memoryStore, biz, null, "How are my sales?", r))!;
    await memoryStore.deleteChat(biz, s1.chat.id);
    expect(await loadChat(memoryStore, biz, s1.chat.id)).toBeNull();
    const s2 = (await saveExchange(memoryStore, biz, s1.chat.id, "How are my sales?", r))!;
    expect(s2.created).toBe(true);
    expect(s2.chat.id).not.toBe(s1.chat.id);
  });

  it("does not open another business's conversation", async () => {
    const r = await ask("How are my sales?");
    const s = (await saveExchange(memoryStore, biz, null, "How are my sales?", r))!;
    expect(await loadChat(memoryStore, "someone-else", s.chat.id)).toBeNull();
  });

  it("remembers a confirmed proposal with its decision, and ignores unknown ones", async () => {
    const q = "What if I close an hour earlier on weekdays?";
    const r = await ask(q);
    const s = (await saveExchange(memoryStore, biz, null, q, { ...(r as any), proposals: [{ kind: "decision", id: "prop_1", title: "Close at 17", note: "", simulationId: null, simulationName: null }] }))!;
    expect(await saveProposalState(memoryStore, biz, s.chat.id, s.answerId!, "prop_1", "saved", "dec_9")).toBe(true);
    expect(await saveProposalState(memoryStore, biz, s.chat.id, s.answerId!, "nope", "dismissed")).toBe(false);
    const a = (await loadChat(memoryStore, biz, s.chat.id))!.messages[1]!;
    expect(a.role === "assistant" && a.answer.proposalStates).toEqual({ prop_1: { state: "saved", decisionId: "dec_9" } });
  });
});
