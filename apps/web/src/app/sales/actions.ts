"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { getDict } from "@/i18n";
import { getLang } from "@/i18n/server";
import { isDemoMode } from "@/lib/supabase/config";
import { loadSalesSetup } from "@/lib/sales/insights";
import { DayEntrySchema, saveDay } from "@/lib/sales/entry";
import { ENTRY_MODES, setEntryMode, type EntryMode } from "@/lib/sales/mode";
import { parseSalesCsv } from "@/lib/sales/csv";
import { importSales, planImport, type ImportPlan } from "@/lib/sales/ingest";
import { loadSampleSales } from "@/lib/sales/demo";
import type { CsvProblem } from "@/lib/sales/csv";
import { logActivity } from "@/lib/activity/log";

async function setup() {
  const s = await loadSalesSetup(getStore());
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  return s;
}

export async function saveDayAction(input: unknown) {
  const s = await setup();
  const res = await saveDay(getStore(), s.business.id, s.today, input);
  if (res.ok) {
    const { day, rows } = DayEntrySchema.parse(input);
    await logActivity(getStore(), s.business.id, { source: "user_provided", detail: { kind: "sales_saved", days: [day], rows: rows.length, via: "entry" } });
    revalidatePath("/sales");
  }
  return res;
}

export async function tapSaleAction(offeringId: string, qty: 1 | -1): Promise<{ ok: true; sold: number } | { ok: false }> {
  const s = await setup();
  if (qty !== 1 && qty !== -1) return { ok: false };
  try {
    return { ok: true, sold: await getStore().recordSale(s.business.id, offeringId, qty) };
  } catch {
    return { ok: false };
  }
}

export async function setModeAction(mode: EntryMode) {
  const s = await setup();
  if (!ENTRY_MODES.includes(mode)) return { ok: false as const };
  await setEntryMode(getStore(), s.business.id, mode, s.today);
  revalidatePath("/sales");
  return { ok: true as const };
}

const MAX_CSV_BYTES = 2_000_000;
const MAX_ROWS = 20_000;

export type CheckCsvResult =
  | { ok: true; plan: ImportPlan; problems: CsvProblem[] }
  | { ok: false; error: "too_big" | "unreadable"; problems: CsvProblem[] };

export async function checkCsvAction(text: string): Promise<CheckCsvResult> {
  const s = await setup();
  if (typeof text !== "string" || text.length > MAX_CSV_BYTES) return { ok: false, error: "too_big", problems: [] };
  const parsed = parseSalesCsv(text);
  if (parsed.rows.length > MAX_ROWS) return { ok: false, error: "too_big", problems: [] };
  const future = parsed.rows.filter((r) => r.day > s.today);
  const rows = parsed.rows.filter((r) => r.day <= s.today);
  if (rows.length === 0) return { ok: false, error: "unreadable", problems: parsed.problems };
  return { ok: true, plan: planImport(s.menu, rows), problems: [...parsed.problems, ...future.map(() => ({ line: 0, code: "bad_date" }) as CsvProblem)].slice(0, 200) };
}

export async function importCsvAction(text: string): Promise<{ ok: true; imported: number; created: number } | { ok: false }> {
  const s = await setup();
  if (typeof text !== "string" || text.length > MAX_CSV_BYTES) return { ok: false };
  const rows = parseSalesCsv(text).rows.filter((r) => r.day <= s.today);
  if (rows.length === 0 || rows.length > MAX_ROWS) return { ok: false };
  try {
    const r = await importSales(getStore(), s.business.id, rows);
    const days = [...new Set(rows.map((x) => x.day))].sort();
    await logActivity(getStore(), s.business.id, { source: "user_provided", detail: { kind: "sales_saved", days: [days[0]!, days.at(-1)!].filter((d, i, a) => a.indexOf(d) === i), rows: r.imported, via: "csv" } });
    revalidatePath("/sales");
    return { ok: true, ...r };
  } catch (e) {
    console.error("csv import failed:", e instanceof Error ? e.message : e);
    return { ok: false };
  }
}

/** Demo mode only. */
export async function loadSampleAction() {
  if (!isDemoMode()) return;
  const s = await setup();
  const t = getDict(await getLang());
  await loadSampleSales(getStore(), s.business.id, s.today, t.sales.insights.sampleNames);
  redirect("/sales?sample=1");
}

/** True when the owner typed the confirm word of their language (case and spaces ignored). */
const wipeConfirmed = (typed: unknown, word: string) => typeof typed === "string" && typed.trim().toLocaleUpperCase() === word.toLocaleUpperCase();

/**
 * Removes every recorded sale of the signed-in owner's business: daily totals and per-sale taps.
 * The owner must type the confirm word; the wipe itself is written to the activity log.
 */
export async function deleteAllSalesAction(typed: unknown): Promise<{ ok: false; error: "confirm" | "failed" }> {
  const s = await setup();
  const t = getDict(await getLang());
  if (!wipeConfirmed(typed, t.sales.wipe.word)) return { ok: false, error: "confirm" };
  const store = getStore();
  let res: { rows: number; taps: number | null };
  let range: string[] = [];
  try {
    range = [...new Set((await store.sales(s.business.id, "2000-01-01", s.today)).map((r) => r.day))].sort();
    res = await store.deleteAllSales(s.business.id);
  } catch (e) {
    console.error("delete all sales failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "failed" };
  }
  await logActivity(store, s.business.id, {
    source: "user_provided",
    detail: { kind: "sales_deleted", rows: res.rows, taps: res.taps, first: range[0] ?? null, last: range.at(-1) ?? null },
  });
  revalidatePath("/sales");
  revalidatePath("/today");
  redirect(`/sales?deleted=${res.rows}${res.taps === null ? "&taps=kept" : ""}`);
}
