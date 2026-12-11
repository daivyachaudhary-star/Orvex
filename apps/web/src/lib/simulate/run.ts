import { cafeHourly, type EngineResult, type InputSource } from "@platform/engines";
import type { Store } from "../store/types";
import { cafeFactsToEngineInput } from "../onboarding/cafe";
import { explainBasis, type BasisCode } from "./explain";
import { WEEKDAYS, draftProblems, draftToEngineScenario, type DayToday, type ScenarioDraft } from "./scenario";

export type CafeResult = EngineResult<cafeHourly.CafeDetail>;

/** Inputs that are not single numbers (hours, staffing, the demand curve): shown in the assumptions list too. */
export interface InputProvenance {
  key: "openingHours" | "staffing" | "demand";
  source: InputSource;
  basis?: string;
}

/** A basis text the screens can translate: its code and values, or null to show it as stored. */
export type ExplainedBasis = { code: BasisCode; values: Record<string, string | number> } | null;

export type LoadResult =
  | { ok: true; business: { name: string; currency: string; timezone: string | null }; today: DayToday[] }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "bad_profile" };

export type RunResult =
  | {
      ok: true;
      result: CafeResult;
      inputs: InputProvenance[];
      /** Translation codes for every basis text, keyed by the text itself. */
      bases: Record<string, ExplainedBasis>;
    }
  | { ok: false; error: "signed_out" | "no_business" | "not_cafe" | "bad_profile" | "invalid" | "failed" };

async function loadInput(store: Store) {
  if (!(await store.getUser())) return { ok: false as const, error: "signed_out" as const };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false as const, error: "no_business" as const };
  if (biz.economicModel !== "capacity_service") return { ok: false as const, error: "not_cafe" as const };
  try {
    const input = cafeFactsToEngineInput(biz, await store.currentFacts(biz.id));
    return { ok: true as const, biz, input };
  } catch {
    return { ok: false as const, error: "bad_profile" as const };
  }
}

/** Today's week per weekday, as the engine will see it. */
export function weekToday(input: cafeHourly.CafeInput): DayToday[] {
  return WEEKDAYS.map((day) => {
    const hours = input.openingHours.value.find((b) => b.days.includes(day));
    if (!hours) return { day, closed: true as const };
    const staff = input.staffing.value.find((b) => b.days.includes(day))?.staff ?? 0;
    return { day, closed: false as const, open: hours.open, close: hours.close, staff };
  });
}

export async function loadSimulationSetup(store: Store): Promise<LoadResult> {
  const r = await loadInput(store);
  if (!r.ok) return r;
  return { ok: true, business: { name: r.biz.name, currency: r.biz.currency, timezone: r.biz.timezone }, today: weekToday(r.input) };
}

/**
 * Run one what-if on the signed-in owner's current profile. The engine does every calculation;
 * this only loads the facts, checks the draft and passes both through.
 */
export async function runScenario(store: Store, draft: ScenarioDraft, name: string): Promise<RunResult> {
  const r = await loadInput(store);
  if (!r.ok) return r;
  if (!draft || !Array.isArray(draft.changes) || draft.changes.length === 0 || draftProblems(draft).length > 0) return { ok: false, error: "invalid" };
  const scenario = cafeHourly.CafeScenarioSchema.safeParse(draftToEngineScenario(draft, name.slice(0, 120) || "What if"));
  if (!scenario.success) return { ok: false, error: "invalid" };
  try {
    const result = cafeHourly.simulateCafe(r.input, scenario.data);
    const demand = r.input.demand[0]!;
    const inputs: InputProvenance[] = [
      { key: "openingHours", source: r.input.openingHours.source, ...(r.input.openingHours.basis ? { basis: r.input.openingHours.basis } : {}) },
      { key: "staffing", source: r.input.staffing.source, ...(r.input.staffing.basis ? { basis: r.input.staffing.basis } : {}) },
      { key: "demand", source: demand.source, ...(demand.basis ? { basis: demand.basis } : {}) },
    ];
    const bases: Record<string, ExplainedBasis> = {};
    for (const b of [...result.assumptionsUsed.map((a) => a.basis), ...inputs.map((i) => i.basis)]) if (b) bases[b] = explainBasis(b);
    return { ok: true, result, inputs, bases };
  } catch {
    return { ok: false, error: "failed" };
  }
}
