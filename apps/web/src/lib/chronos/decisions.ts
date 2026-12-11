/**
 * Decisions the owner confirmed from CHRONOS. Placeholder until the decision log (Part 4) lands:
 * then `recordDecision` should call that log instead. Held in server memory, so it is lost on restart.
 */
export interface ConfirmedDecision {
  id: string;
  title: string;
  note: string;
  simulationName: string | null;
  at: string;
}

const g = globalThis as unknown as { __orvexChronosDecisions?: ConfirmedDecision[] };
const list = (g.__orvexChronosDecisions ??= []);

export async function recordDecision(d: Omit<ConfirmedDecision, "at">): Promise<ConfirmedDecision> {
  const saved = { ...d, at: new Date().toISOString() };
  list.push(saved);
  return saved;
}

export function confirmedDecisions(): ConfirmedDecision[] {
  return [...list];
}
