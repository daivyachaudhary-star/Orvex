import type { RunResult } from "../simulate/run";
import { presetsFor, type DayToday, type ScenarioDraft } from "../simulate/scenario";
import type { ProfitBand } from "../activity/types";
import { profitBand } from "../activity/log";

export interface Idea {
  /** Preset id: its label is t.simulate.presets[id], filled with `values`. */
  id: string;
  values: Record<string, string | number>;
  draft: ScenarioDraft;
  verdict: string;
  profit: ProfitBand;
}

/**
 * Runs every ready-made change that fits this week and keeps the best few by likely weekly profit.
 * Simulations on the owner's numbers, not predictions; the engine does all the maths.
 */
export async function rankIdeas(run: (draft: ScenarioDraft, name: string) => Promise<RunResult> | RunResult, week: DayToday[], keep = 3): Promise<Idea[]> {
  const out: Idea[] = [];
  for (const p of presetsFor(week)) {
    const draft: ScenarioDraft = { kind: p.kind, changes: p.changes };
    const r = await run(draft, p.id);
    if (!r.ok) continue;
    const profit = profitBand(r.result);
    if (profit) out.push({ id: p.id, values: p.values, draft, verdict: r.result.verdict, profit });
  }
  return out.sort((a, b) => b.profit.p50 - a.profit.p50).slice(0, keep);
}
