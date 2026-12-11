"use server";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { recordDecision, saveCheckIn, todayIn, type CheckInForm, type CheckInResult, type RecordDecisionForm, type RecordResult } from "@/lib/decisions/record";
import type { ScenarioDraft } from "@/lib/simulate/scenario";

async function today() {
  const biz = await getStore().getMyBusiness();
  return todayIn(biz?.timezone);
}

/** Re-runs the what-if on the server and pins that result. The browser's copy of the result is never trusted. */
export async function recordDecisionAction(draft: ScenarioDraft, scenarioName: string, form: RecordDecisionForm): Promise<RecordResult> {
  const res = await recordDecision(getStore(), draft, typeof scenarioName === "string" ? scenarioName : "", form, await today());
  if (res.ok) revalidatePath("/decisions");
  return res;
}

export async function checkInAction(decisionId: string, form: CheckInForm): Promise<CheckInResult> {
  const res = await saveCheckIn(getStore(), String(decisionId), form, await today());
  if (res.ok) {
    revalidatePath("/decisions");
    revalidatePath(`/decisions/${decisionId}`);
  }
  return res;
}
