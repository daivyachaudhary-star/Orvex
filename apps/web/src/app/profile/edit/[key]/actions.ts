"use server";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { updateProfileFact, type UpdateResult } from "@/lib/profile/update";

export async function saveFact(key: string, value: unknown, back: "profile" | "simulate"): Promise<UpdateResult> {
  const res = await updateProfileFact(getStore(), key, value, new Date().toISOString().slice(0, 10));
  if (res.ok) redirect(`/${back === "simulate" ? "simulate" : "profile"}?updated=${encodeURIComponent(key)}`);
  return res;
}
