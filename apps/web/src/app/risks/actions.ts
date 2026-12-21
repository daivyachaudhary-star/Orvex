"use server";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { todayIn } from "@/lib/sales/day";
import { loadRiskSetup, saveDayActual, survivalOn, type DayEntryResult, type SurvivalAsk } from "@/lib/risks/load";
import type { cafeHourly } from "@platform/engines";

export type SurvivalResponse = { ok: true; result: cafeHourly.SurvivalResult & { rentRise: number } } | { ok: false };

/** Runs the survival check on the owner's current profile. Nothing is saved. */
export async function survivalAction(ask: SurvivalAsk): Promise<SurvivalResponse> {
  const r = await loadRiskSetup(getStore());
  if (!r.ok) return { ok: false };
  try {
    return { ok: true, result: survivalOn(r.setup, ask) };
  } catch {
    return { ok: false };
  }
}

export async function saveDayActualAction(raw: { day: unknown; revenueGross: unknown; customers: unknown; staff: unknown }): Promise<DayEntryResult> {
  const store = getStore();
  const biz = await store.getMyBusiness();
  const res = await saveDayActual(store, raw, todayIn(biz?.timezone));
  if (res.ok) revalidatePath("/risks/backtest");
  return res;
}

export async function deleteDayActualAction(day: string): Promise<{ ok: boolean }> {
  const store = getStore();
  if (!(await store.getUser())) return { ok: false };
  const biz = await store.getMyBusiness();
  if (!biz || typeof day !== "string") return { ok: false };
  try {
    await store.deleteDayActual(biz.id, day);
    revalidatePath("/risks/backtest");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
