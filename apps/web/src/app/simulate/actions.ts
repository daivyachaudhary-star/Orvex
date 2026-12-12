"use server";
import { getStore } from "@/lib/store";
import { runSampleScenario, runScenario, sweepOnInput, sweepScenario, sampleInput, type RunResult, type SweepKind, type SweepResult } from "@/lib/simulate/run";
import type { ScenarioDraft } from "@/lib/simulate/scenario";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Runs one what-if on the owner's current profile, or on the sample café (made-up starting numbers, no account).
 * Nothing is saved here: the decision log is a separate, explicit step.
 */
export async function simulateDraft(draft: ScenarioDraft, name: string, sample = false): Promise<RunResult> {
  const label = typeof name === "string" ? name : "";
  return sample === true ? runSampleScenario(draft, label, today()) : runScenario(getStore(), draft, label);
}

/** Every position of the quick what-if slider, computed by the engine up front. */
export async function sweepWhatIf(kind: SweepKind, sample = false): Promise<SweepResult> {
  const k: SweepKind = kind === "close" ? "close" : "staff";
  return sample === true ? sweepOnInput(sampleInput(today()), k) : sweepScenario(getStore(), k);
}
