"use server";
import { getStore } from "@/lib/store";
import { getLang } from "@/i18n/server";
import { runChronos } from "@/lib/chronos/agent";
import { chronosModel } from "@/lib/chronos/model";
import { recordDecision } from "@/lib/chronos/decisions";
import { updateProfileFact, type UpdateResult } from "@/lib/profile/update";
import type { ChatState, ChronosReply } from "@/lib/chronos/types";

const today = () => new Date().toISOString().slice(0, 10);

/** One owner message → one CHRONOS answer. The browser keeps the conversation; nothing is stored here. */
export async function askChronos(state: ChatState, message: string): Promise<ChronosReply> {
  const safe: ChatState = {
    turns: Array.isArray(state?.turns) ? state.turns.filter((t) => (t.role === "user" || t.role === "assistant") && typeof t.text === "string").slice(-40) : [],
    sims: Array.isArray(state?.sims) ? state.sims : [],
  };
  return runChronos({ store: getStore(), model: chronosModel(), lang: await getLang(), state: safe, message: typeof message === "string" ? message : "", today: today() });
}

/** The owner pressed "Yes, save it" on a profile change CHRONOS proposed. Same rules as editing the profile by hand. */
export async function confirmFactUpdate(key: string, value: unknown): Promise<UpdateResult> {
  return updateProfileFact(getStore(), key, value, today());
}

export async function confirmDecision(d: { id: string; title: string; note: string; simulationName: string | null }): Promise<{ ok: boolean }> {
  const store = getStore();
  if (!(await store.getUser()) || typeof d?.title !== "string" || !d.title.trim()) return { ok: false };
  await recordDecision({ id: String(d.id).slice(0, 80), title: d.title.slice(0, 160), note: String(d.note ?? "").slice(0, 500), simulationName: d.simulationName ? String(d.simulationName).slice(0, 120) : null });
  return { ok: true };
}
