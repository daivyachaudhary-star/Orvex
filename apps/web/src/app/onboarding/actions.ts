"use server";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { completeCafeOnboarding, joinWaitlist, type ActionResult } from "@/lib/onboarding/complete";

export async function submitCafeOnboarding(answers: unknown): Promise<ActionResult> {
  const today = new Date().toISOString().slice(0, 10);
  const res = await completeCafeOnboarding(getStore(), answers, today);
  if (res.ok) redirect("/profile");
  if (res.detail) console.error("onboarding failed:", res.detail);
  return { ok: false, error: res.error };
}

export async function submitWaitlist(industryId: string, name: string): Promise<ActionResult> {
  const res = await joinWaitlist(getStore(), industryId, name);
  if (!res.ok && res.detail) console.error("waitlist failed:", res.detail);
  return res.ok ? res : { ok: false, error: res.error };
}
