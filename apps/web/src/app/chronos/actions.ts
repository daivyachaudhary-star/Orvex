"use server";
import { getStore } from "@/lib/store";
import { getLang } from "@/i18n/server";
import { runChronos } from "@/lib/chronos/agent";
import { builtinModel } from "@/lib/chronos/builtin";
import { chronosModel } from "@/lib/chronos/model";
import { DEFAULT_CHECK_IN_DAYS, recordDecision, todayIn } from "@/lib/decisions/record";
import { updateProfileFact, type UpdateResult } from "@/lib/profile/update";
import { loadChat, saveExchange, saveProposalState, stateFrom, type ChatView } from "@/lib/chronos/history";
import type { ChatSummary } from "@/lib/store/types";
import type { ChatState, ChronosReply, SimRef } from "@/lib/chronos/types";

const today = () => new Date().toISOString().slice(0, 10);

export interface AskResult {
  reply: ChronosReply;
  /** The saved conversation this exchange went into; null if it could not be saved. */
  chat: ChatSummary | null;
  /** Id of the saved answer, for remembering what the owner did with its proposals. */
  answerId: string | null;
}

/**
 * One owner message → one CHRONOS answer, saved to the owner's conversation history.
 * In a saved conversation the earlier turns come from the database; the browser's copy is used only
 * when nothing could be loaded (a new conversation, or saving isn't set up). Saving never blocks the answer.
 */
export async function askChronos(chatId: string | null, state: ChatState, message: string): Promise<AskResult> {
  const store = getStore();
  const biz = await store.getMyBusiness().catch(() => null);
  let safe: ChatState = {
    turns: Array.isArray(state?.turns) ? state.turns.filter((t) => (t.role === "user" || t.role === "assistant") && typeof t.text === "string").slice(-40) : [],
    sims: Array.isArray(state?.sims) ? state.sims : [],
  };
  let id = typeof chatId === "string" && chatId ? chatId : null;
  if (id && biz) {
    try {
      const view = await loadChat(store, biz.id, id);
      if (view) safe = stateFrom(view.messages);
      else id = null;
    } catch (e) {
      console.error("[chronos] loading conversation failed", e instanceof Error ? e.message : e);
    }
  }
  const text = typeof message === "string" ? message : "";
  const reply = await runChronos({ store, model: chronosModel(), lang: await getLang(), state: safe, message: text, today: today(), fallback: builtinModel() });
  if (!biz) return { reply, chat: null, answerId: null };
  try {
    const saved = await saveExchange(store, biz.id, id, text, reply);
    return { reply, chat: saved?.chat ?? null, answerId: saved?.answerId ?? null };
  } catch (e) {
    console.error("[chronos] saving conversation failed", e instanceof Error ? e.message : e);
    return { reply, chat: null, answerId: null };
  }
}

/** Remembers a confirmed or dismissed proposal in the saved conversation, so it shows the same when reopened. */
export async function rememberProposal(chatId: string, answerId: string, proposalId: string, state: "saved" | "dismissed", decisionId?: string): Promise<void> {
  if (state !== "saved" && state !== "dismissed") return;
  const store = getStore();
  const biz = await store.getMyBusiness();
  if (!biz) return;
  try {
    await saveProposalState(store, biz.id, String(chatId), String(answerId), String(proposalId), state, typeof decisionId === "string" ? decisionId : undefined);
  } catch (e) {
    console.error("[chronos] saving proposal state failed", e instanceof Error ? e.message : e);
  }
}

/** One of the owner's saved conversations, to show in the chat; null if it isn't theirs or is gone. */
export async function openChat(chatId: string): Promise<ChatView | null> {
  const store = getStore();
  const biz = await store.getMyBusiness();
  if (!biz) return null;
  try {
    return await loadChat(store, biz.id, String(chatId));
  } catch (e) {
    console.error("[chronos] opening conversation failed", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Deletes one of the owner's saved conversations, with all its messages. */
export async function deleteChat(chatId: string): Promise<{ ok: boolean }> {
  const store = getStore();
  const biz = await store.getMyBusiness();
  if (!biz || typeof chatId !== "string" || !chatId) return { ok: false };
  try {
    await store.deleteChat(biz.id, chatId);
    return { ok: true };
  } catch (e) {
    console.error("[chronos] deleting conversation failed", e instanceof Error ? e.message : e);
    return { ok: false };
  }
}

/** The owner pressed "Yes, save it" on a profile change CHRONOS proposed. Same rules as editing the profile by hand. */
export async function confirmFactUpdate(key: string, value: unknown): Promise<UpdateResult> {
  return updateProfileFact(getStore(), key, value, today(), "chronos");
}

/**
 * The owner pressed "Yes, save it" on a decision CHRONOS proposed. It goes into the same decision log as
 * a decision recorded from the simulator: the scenario is run again on the server and that prediction is pinned.
 */
export async function confirmDecision(
  d: { title: string; note: string; simulationId: string | null },
  sims: SimRef[],
): Promise<{ ok: true; id: string } | { ok: false }> {
  const store = getStore();
  if (typeof d?.title !== "string" || !d.title.trim()) return { ok: false };
  const sim = Array.isArray(sims) ? sims.find((s) => s?.id === d.simulationId) : undefined;
  if (!sim?.draft) return { ok: false };
  const biz = await store.getMyBusiness();
  const day = todayIn(biz?.timezone);
  const res = await recordDecision(store, sim.draft, String(sim.name ?? "").slice(0, 120), { title: d.title.slice(0, 120), note: String(d.note ?? "").slice(0, 1000), startsOn: day, checkInDays: DEFAULT_CHECK_IN_DAYS }, day, "chronos");
  return res.ok ? { ok: true, id: res.id } : { ok: false };
}
