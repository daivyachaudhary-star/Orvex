"use server";
import { getStore } from "@/lib/store";
import { runScenario, type RunResult } from "@/lib/simulate/run";
import type { ScenarioDraft } from "@/lib/simulate/scenario";

/** Runs one what-if on the owner's current profile. Nothing is saved yet (the decision log comes in Part 4). */
export async function simulateDraft(draft: ScenarioDraft, name: string): Promise<RunResult> {
  return runScenario(getStore(), draft, typeof name === "string" ? name : "");
}
