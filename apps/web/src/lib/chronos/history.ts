/**
 * Saved CHRONOS conversations. Every question is saved with the answer exactly as the app showed it
 * (text, sources, charts, the simulations it ran), so a reopened conversation looks the same and can
 * carry on: the next question is answered from the saved turns, not from what the browser sends.
 */
import type { ChatSummary, StoredChatMessage, Store } from "../store/types";
import type { ChatState, ChronosReply, PastTurn, SimRef } from "./types";

export type SavedAnswer = Omit<Extract<ChronosReply, { ok: true }>, "ok"> & {
  /** What the owner did with each proposal: only final choices are kept. */
  proposalStates?: Record<string, { state: "saved" | "dismissed"; decisionId?: string }>;
};

export type ChatErrorCode = Extract<ChronosReply, { ok: false }>["error"];

export type SavedMessage =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; answer: SavedAnswer }
  | { id: string; role: "error"; error: ChatErrorCode };

export interface ChatView {
  chat: ChatSummary;
  messages: SavedMessage[];
}

/** Turns the conversation keeps for the model, as before saving existed. */
const MAX_TURNS = 40;

/** Errors that mean nothing was asked: not worth a history entry. */
const NOT_SAVED: ChatErrorCode[] = ["signed_out", "no_business", "not_cafe", "empty", "too_long"];

/** The first question, on one line and short enough for the history list. */
export function titleFrom(question: string): string {
  const one = question.replace(/\s+/g, " ").trim();
  return one.length <= 80 ? one : `${one.slice(0, 79).trimEnd()}…`;
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null;

/** Reads stored rows back, dropping anything that doesn't look like what the app saves. */
export function readMessages(rows: StoredChatMessage[]): SavedMessage[] {
  const out: SavedMessage[] = [];
  for (const r of rows) {
    const b = r.body;
    if (!isObj(b)) continue;
    if (r.role === "user" && typeof b.text === "string") out.push({ id: r.id, role: "user", text: b.text });
    else if (r.role === "error" && typeof b.error === "string") out.push({ id: r.id, role: "error", error: b.error as ChatErrorCode });
    else if (r.role === "assistant" && isObj(b.answer) && typeof b.answer.text === "string") {
      const a = b.answer;
      out.push({
        id: r.id,
        role: "assistant",
        answer: {
          ...a,
          flags: Array.isArray(a.flags) ? a.flags : [],
          trace: Array.isArray(a.trace) ? a.trace : [],
          proposals: Array.isArray(a.proposals) ? a.proposals : [],
          sims: Array.isArray(a.sims) ? a.sims : [],
          sources: isObj(a.sources) ? a.sources : { profile: null, assumedInSims: [], simulations: [] },
          allowed: Array.isArray(a.allowed) ? a.allowed : [],
          followUps: Array.isArray(a.followUps) ? a.followUps : [],
          chart: a.chart ?? null,
          outcome: a.outcome ?? null,
          revised: Boolean(a.revised),
          mode: a.mode === "llm" ? "llm" : "builtin",
          model: typeof a.model === "string" ? a.model : "",
        } as SavedAnswer,
      });
    }
  }
  return out;
}

/** What the model sees of a saved conversation: the last turns and every simulation run in it. */
export function stateFrom(messages: SavedMessage[]): ChatState {
  const turns: PastTurn[] = [];
  const sims: SimRef[] = [];
  for (const m of messages) {
    if (m.role === "user") turns.push({ role: "user", text: m.text });
    else if (m.role === "assistant") {
      turns.push({ role: "assistant", text: m.answer.text, allowed: m.answer.allowed });
      sims.push(...m.answer.sims);
    }
  }
  return { turns: turns.slice(-MAX_TURNS), sims };
}

export async function loadChat(store: Store, businessId: string, id: string): Promise<ChatView | null> {
  if (typeof id !== "string" || !id || id.length > 100) return null;
  const found = await store.getChat(businessId, id);
  return found ? { chat: found.chat, messages: readMessages(found.messages) } : null;
}

/**
 * Saves one question and its answer (or the error it got). Starts a new conversation when `chatId`
 * is null or no longer exists. Returns null when there was nothing worth saving.
 */
export async function saveExchange(
  store: Store,
  businessId: string,
  chatId: string | null,
  question: string,
  reply: ChronosReply,
): Promise<{ chat: ChatSummary; created: boolean; answerId: string | null } | null> {
  const q = question.trim();
  if (!q || (!reply.ok && NOT_SAVED.includes(reply.error))) return null;
  let chat = chatId ? (await store.getChat(businessId, chatId))?.chat ?? null : null;
  const created = !chat;
  chat ??= await store.createChat(businessId, titleFrom(q));
  const answer = reply.ok ? (({ ok: _ok, ...rest }) => rest)(reply) : null;
  const ids = await store.addChatMessages(chat.id, [
    { role: "user", body: { text: q } },
    answer ? { role: "assistant", body: { answer } } : { role: "error", body: { error: (reply as { error: string }).error } },
  ]);
  return { chat, created, answerId: answer ? ids[1] ?? null : null };
}

/** Remembers that the owner confirmed (with the saved decision's id) or dismissed a proposal. */
export async function saveProposalState(
  store: Store,
  businessId: string,
  chatId: string,
  messageId: string,
  proposalId: string,
  state: "saved" | "dismissed",
  decisionId?: string,
): Promise<boolean> {
  const view = await loadChat(store, businessId, chatId);
  const msg = view?.messages.find((m) => m.id === messageId);
  if (!msg || msg.role !== "assistant" || !msg.answer.proposals.some((p) => p.id === proposalId)) return false;
  const answer: SavedAnswer = {
    ...msg.answer,
    proposalStates: { ...msg.answer.proposalStates, [proposalId]: decisionId ? { state, decisionId } : { state } },
  };
  await store.updateChatMessage(chatId, messageId, { answer });
  return true;
}
