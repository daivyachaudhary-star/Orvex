"use server";
import { getStore } from "@/lib/store";
import { runSampleScenario, runScenario, sweepOnInput, sweepScenario, sampleInput, type RunResult, type SweepKind, type SweepResult } from "@/lib/simulate/run";
import type { ScenarioDraft } from "@/lib/simulate/scenario";
import { isRepeatRun, logActivity, profitBand } from "@/lib/activity/log";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Runs one what-if on the owner's current profile, or on the sample café (made-up starting numbers, no account).
 * Nothing is saved here: the decision log is a separate, explicit step.
 */
export async function simulateDraft(draft: ScenarioDraft, name: string, sample = false): Promise<RunResult> {
  const label = typeof name === "string" ? name : "";
  if (sample === true) return runSampleScenario(draft, label, today());
  const store = getStore();
  const res = await runScenario(store, draft, label);
  if (res.ok) await logRun(draft, res.result);
  return res;
}

/** A run on the owner's own numbers goes into the activity log (once, if the same change is re-run straight away). */
async function logRun(draft: ScenarioDraft, result: Extract<RunResult, { ok: true }>["result"]) {
  const store = getStore();
  const biz = await store.getMyBusiness().catch(() => null);
  if (!biz) return;
  const json = JSON.stringify({ kind: draft.kind, changes: draft.changes });
  if (await isRepeatRun(store, biz.id, json)) return;
  await logActivity(store, biz.id, {
    source: "simulated",
    detail: { kind: "simulation_run", name: result.scenarioName.slice(0, 120), scenarioKind: draft.kind, draft: JSON.parse(json), verdict: result.verdict, profit: profitBand(result) },
  });
}

/** Every position of the quick what-if slider, computed by the engine up front. */
export async function sweepWhatIf(kind: SweepKind, sample = false): Promise<SweepResult> {
  const k: SweepKind = kind === "close" ? "close" : "staff";
  return sample === true ? sweepOnInput(sampleInput(today()), k) : sweepScenario(getStore(), k);
}
