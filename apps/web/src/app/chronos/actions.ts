"use server";
import { getStore } from "@/lib/store";
import { getLang } from "@/i18n/server";
import { runChronos } from "@/lib/chronos/agent";
import { builtinModel } from "@/lib/chronos/builtin";
import { chronosModel } from "@/lib/chronos/model";
import { DEFAULT_CHECK_IN_DAYS, recordDecision, todayIn } from "@/lib/decisions/record";
import { updateProfileFact, type UpdateResult } from "@/lib/profile/update";
import type { ChatState, ChronosReply, SimRef } from "@/lib/chronos/types";

const today = () => new Date().toISOString().slice(0, 10);

/** One owner message → one CHRONOS answer. The browser keeps the conversation; nothing is stored here. */
export async function askChronos(state: ChatState, message: string): Promise<ChronosReply> {
  const safe: ChatState = {
    turns: Array.isArray(state?.turns) ? state.turns.filter((t) => (t.role === "user" || t.role === "assistant") && typeof t.text === "string").slice(-40) : [],
    sims: Array.isArray(state?.sims) ? state.sims : [],
  };
  return runChronos({ store: getStore(), model: chronosModel(), lang: await getLang(), state: safe, message: typeof message === "string" ? message : "", today: today(), fallback: builtinModel() });
}

/** The owner pressed "Yes, save it" on a profile change CHRONOS proposed. Same rules as editing the profile by hand. */
export async function confirmFactUpdate(key: string, value: unknown): Promise<UpdateResult> {
  return updateProfileFact(getStore(), key, value, today());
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
  const res = await recordDecision(store, sim.draft, String(sim.name ?? "").slice(0, 120), { title: d.title.slice(0, 120), note: String(d.note ?? "").slice(0, 1000), startsOn: day, checkInDays: DEFAULT_CHECK_IN_DAYS }, day);
  return res.ok ? { ok: true, id: res.id } : { ok: false };
}
