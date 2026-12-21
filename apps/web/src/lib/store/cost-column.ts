/** True when Postgres or PostgREST says offering.unit_cost doesn't exist (migration 20261221130000 not applied). */
export function missingCostColumn(e: { code?: string; message?: string }) {
  return (e.code === "PGRST204" || e.code === "42703") && /unit_cost/.test(e.message ?? "");
}
