import type { Warning } from "@platform/engines";

/** Warning codes the screens have their own words for. Others fall back to the engine's English message. */
export const KNOWN_WARNINGS = [
  "DEMAND_OUTSIDE_HOURS",
  "OPEN_WITHOUT_STAFF",
  "STAFF_IN_CLOSED_HOURS",
  "NEW_DAY_NO_ANCHOR",
  "BELOW_MIN_STAFF",
  "NEW_HOURS_ESTIMATED",
  "DEFAULTS_DOMINATE",
  "UNDERSTAFFED_HOURS",
  "STAFF_CUT_LOOKS_FREE",
  "SERVICE_LOSS_ASSUMED",
  "PRICE_REACTION_ASSUMED",
  "PRICE_VERDICT_HELD_BACK",
  "PRICE_CHANGE_LARGE",
  "PRICE_STEADY_STATE",
  "OWNER_TIME_TRADE",
  "OWNER_VALUE_ASSUMED",
  "OWNER_HIRE_NOT_COUNTED",
  "OWNER_OFF_NOBODY_ON_SHIFT",
] as const;
export type KnownWarning = (typeof KNOWN_WARNINGS)[number];

export const isKnownWarning = (w: Warning): w is Warning & { code: KnownWarning } => (KNOWN_WARNINGS as readonly string[]).includes(w.code);

const SEVERITY_ORDER = { serious: 0, caution: 1, info: 2 } as const;
export const sortWarnings = (ws: Warning[]) => [...ws].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
