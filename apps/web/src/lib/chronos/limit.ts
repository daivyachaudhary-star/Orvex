/**
 * Cost guard: questions per business per day that go to a paid model. The demo model is free and not counted.
 * Kept in server memory: good enough for one server; with several instances, move it to the database.
 */
const g = globalThis as unknown as { __orvexChronosUsage?: Map<string, number> };
const usage = (g.__orvexChronosUsage ??= new Map());

export function dailyLimit(): number {
  const n = Number(process.env.CHRONOS_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 30;
}

/** Counts one question. False when today's limit is already used up. */
export function takeQuestion(businessId: string, day: string, limit = dailyLimit()): boolean {
  const key = `${businessId}:${day}`;
  const used = usage.get(key) ?? 0;
  if (used >= limit) return false;
  usage.set(key, used + 1);
  if (usage.size > 10_000) for (const k of usage.keys()) if (!k.endsWith(day)) usage.delete(k);
  return true;
}

export function resetUsage() {
  usage.clear();
}
