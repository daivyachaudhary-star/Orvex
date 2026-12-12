import type { Store } from "../store/types";

/** How the owner prefers to enter sales. Both write the same daily totals. */
export const ENTRY_MODES = ["end_of_day", "per_sale"] as const;
export type EntryMode = (typeof ENTRY_MODES)[number];
export const DEFAULT_ENTRY_MODE: EntryMode = "end_of_day";

/** Settings are facts too (versioned, owner-given), but under "setting." so the profile hides them. */
export const ENTRY_MODE_KEY = "setting.sales_entry_mode";
export const isSettingKey = (key: string) => key.startsWith("setting.");

export async function getEntryMode(store: Store, businessId: string): Promise<EntryMode> {
  const f = (await store.currentFacts(businessId)).find((x) => x.key === ENTRY_MODE_KEY);
  return (ENTRY_MODES as readonly unknown[]).includes(f?.value) ? (f!.value as EntryMode) : DEFAULT_ENTRY_MODE;
}

export async function setEntryMode(store: Store, businessId: string, mode: EntryMode, today: string) {
  await store.recordFacts(businessId, [{ key: ENTRY_MODE_KEY, value: mode, unit: "mode", source: "user_provided", asOf: today }]);
}
