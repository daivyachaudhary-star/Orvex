import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { updateProfileFact } from "../src/lib/profile/update";
import { saveMenu } from "../src/lib/sales/menu";
import { recordDecision, saveCheckIn } from "../src/lib/decisions/record";
import { isRepeatRun, logActivity, readActivity } from "../src/lib/activity/log";
import { buildDecisions, buildSales } from "../src/lib/today/build";
import { rankIdeas } from "../src/lib/today/ideas";
import { demoCafe } from "../src/lib/demo/cafe";
import { activityText } from "../src/components/activity/activity-list";
import { runSampleScenario, sampleSetup } from "../src/lib/simulate/run";
import type { ScenarioDraft } from "../src/lib/simulate/scenario";
import type { Offering, SalesRow, Store } from "../src/lib/store/types";
import { en } from "../src/i18n/en";
import { et } from "../src/i18n/et";
import { ru } from "../src/i18n/ru";

const answers = {
  businessName: "Kohvik Lumi", region: "EE", city: "Tallinn", openingHours: null, customersPerDay: null, avgSpendGross: null,
  revenueMonthlyGross: null, staffOnShift: null, staffHourlyCost: null, fixedCostsMonthly: null, foodCostPercent: null, goals: [],
};
const TODAY = "2026-12-21";
const staffCut: ScenarioDraft = { kind: "staffing", changes: [{ kind: "set_staff", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, staff: 1 }] };

beforeEach(async () => {
  resetMemoryStore();
  await completeCafeOnboarding(memoryStore, answers, "2026-10-01");
});
const biz = async () => (await memoryStore.getMyBusiness())!;
const kinds = async () => (await memoryStore.listActivity((await biz()).id, 50)).map((e) => e.kind);

describe("activity log", () => {
  it("records profile edits, menu and price changes, decisions and check-ins, newest first", async () => {
    const b = await biz();
    expect(await updateProfileFact(memoryStore, "staff_hourly_cost", 16, TODAY)).toEqual({ ok: true });
    const first = await saveMenu(memoryStore, b.id, [{ name: "Latte", unitPrice: 3.9, madeAhead: false, category: null }]);
    expect(first.ok).toBe(true);
    const latte = first.ok ? first.menu[0]! : null;
    await saveMenu(memoryStore, b.id, [{ id: latte!.id, name: "Latte", unitPrice: 4.3, madeAhead: false, category: null }]);
    const d = await recordDecision(memoryStore, staffCut, "One fewer", { title: "One fewer", startsOn: "2026-11-01", checkInDays: 30 }, TODAY);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(await saveCheckIn(memoryStore, d.id, { periodEnd: "2026-12-01", entered: "week", revenueIncludesVat: false, actual: { revenue: 4000 } }, TODAY)).toEqual({ ok: true });
    expect(await kinds()).toEqual(["check_in_recorded", "decision_recorded", "price_changed", "menu_saved", "fact_edited"]);

    const events = await memoryStore.listActivity(b.id, 50);
    const fact = events.find((e) => e.kind === "fact_edited")!;
    expect(fact).toMatchObject({ actor: "owner", source: "user_provided", detail: { key: "staff_hourly_cost", to: 16, fromSource: "default" } });
    expect(events.find((e) => e.kind === "price_changed")!.detail).toEqual({ kind: "price_changed", item: "Latte", from: 3.9, to: 4.3 });
    expect(events.find((e) => e.kind === "decision_recorded")).toMatchObject({ source: "simulated" });
    for (const t of [en, et, ru]) for (const e of events) expect(activityText(t, "en", "EUR", e)).not.toMatch(/\{\w+\}|undefined/);
  });

  it("marks what the owner confirmed from CHRONOS", async () => {
    await updateProfileFact(memoryStore, "staff_hourly_cost", 15, TODAY, "chronos");
    expect((await memoryStore.listActivity((await biz()).id, 5))[0]).toMatchObject({ actor: "chronos", kind: "fact_edited" });
  });

  it("does not log a refused edit, and never breaks the action when the log can't be written", async () => {
    expect(await updateProfileFact(memoryStore, "staff_hourly_cost", -3, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await kinds()).toEqual([]);
    const broken: Store = { ...memoryStore, addActivity: async () => { throw new Error("relation activity_event does not exist"); }, listActivity: async () => { throw new Error("nope"); } };
    expect(await updateProfileFact(broken, "staff_hourly_cost", 17, TODAY)).toEqual({ ok: true });
    expect(await readActivity(broken, "x", 5)).toEqual({ events: [], available: false });
  });

  it("logs the same what-if only once when it is re-run straight away", async () => {
    const b = await biz();
    const draft = JSON.stringify({ kind: staffCut.kind, changes: staffCut.changes });
    expect(await isRepeatRun(memoryStore, b.id, draft)).toBe(false);
    await logActivity(memoryStore, b.id, { source: "simulated", detail: { kind: "simulation_run", name: "x", scenarioKind: "staffing", draft: JSON.parse(draft), verdict: "better", profit: null } });
    expect(await isRepeatRun(memoryStore, b.id, draft)).toBe(true);
    expect(await isRepeatRun(memoryStore, b.id, draft, Date.now() + 11 * 60_000)).toBe(false);
  });
});

describe("Today", () => {
  const menu: Offering[] = [
    { id: "a", name: "Bun", category: null, unitPrice: 3, madeAhead: true, position: 0, unitCost: null },
    { id: "b", name: "Tea", category: null, unitPrice: null, madeAhead: false, position: 1, unitCost: null },
  ];
  const row = (day: string, id: string, sold: number, unsold: number | null): SalesRow => ({ day, offeringId: id, sold, unsold, origin: "manual", source: "user_provided" });

  it("shows the latest recorded day against a usual same weekday", () => {
    // 2026-12-21 is a Monday. Two earlier Mondays sold 20 and 30 buns.
    const rows = [row("2026-12-07", "a", 20, 5), row("2026-12-14", "a", 30, 0), row("2026-12-20", "a", 10, 10), row("2026-12-21", "a", 30, 10), row("2026-12-21", "b", 5, null)];
    const s = buildSales(menu, new Map(menu.map((o) => [o.id, o])), rows, "2026-12-21");
    expect(s).toMatchObject({ day: "2026-12-21", units: 35, revenue: 90, revenueComplete: false, unsold: 10, usualUnits: 25, usualDays: 2, top: { name: "Bun", sold: 30 } });
    expect(s.wasteRate).toBeCloseTo(0.25);
  });

  it("says nothing was recorded rather than showing stale numbers", () => {
    const s = buildSales(menu, new Map(menu.map((o) => [o.id, o])), [row("2026-12-01", "a", 20, 0)], "2026-12-21");
    expect(s.day).toBeNull();
    expect(buildSales([], new Map(), [], "2026-12-21").hasMenu).toBe(false);
  });

  it("lists check-ins that are due and compares checked decisions with their prediction", async () => {
    const d1 = await recordDecision(memoryStore, staffCut, "Cut", { title: "Cut", startsOn: "2026-10-20", checkInDays: 30 }, TODAY);
    const d2 = await recordDecision(memoryStore, staffCut, "Later", { title: "Later", startsOn: "2026-12-10", checkInDays: 30 }, TODAY);
    if (!d1.ok || !d2.ok) throw new Error("not recorded");
    const b = await biz();
    let td = buildDecisions(await memoryStore.listDecisions(b.id), TODAY);
    expect(td.due.map((d) => d.title)).toEqual(["Cut"]);
    expect(td.next?.title).toBe("Later");
    await saveCheckIn(memoryStore, d1.id, { periodEnd: "2026-11-20", entered: "week", revenueIncludesVat: false, actual: { revenue: 5000, labourCost: 2000 } }, TODAY);
    td = buildDecisions(await memoryStore.listDecisions(b.id), TODAY);
    expect(td.due).toEqual([]);
    expect(td.checked[0]).toMatchObject({ title: "Cut", total: 2, revenue: { actual: 5000 } });
  });

  it("ranks the ready-made ideas by likely weekly profit", async () => {
    const setup = sampleSetup(TODAY);
    const ideas = await rankIdeas((d, n) => runSampleScenario(d, n, TODAY), setup.today);
    expect(ideas.length).toBe(3);
    expect(ideas[0]!.profit.p50).toBeGreaterThanOrEqual(ideas[1]!.profit.p50);
  });
});

describe("demo café", () => {
  it("has eight weeks of sales, a checked decision, one due and one ahead, all from real engine runs", () => {
    for (const t of [en, et, ru]) {
      const demo = demoCafe(TODAY, t);
      expect(demo.data.sample).toBe(true);
      expect(demo.data.sales.day).toBe("2026-12-20");
      expect(demo.data.sales.usualUnits).not.toBeNull();
      expect(demo.data.tomorrow.items.length).toBeGreaterThan(0);
      expect(demo.decisions).toHaveLength(3);
      expect(demo.data.decisions.checked).toHaveLength(1);
      expect(demo.data.decisions.due).toHaveLength(1);
      expect(demo.data.decisions.next).not.toBeNull();
      for (const d of demo.decisions) expect(d.engine.runs).toBeGreaterThan(0);
      expect(demo.events.length).toBeGreaterThan(6);
      expect(demo.events.some((e) => e.actor === "chronos")).toBe(true);
      for (const e of demo.events) expect(activityText(t, "en", "EUR", e)).not.toMatch(/\{\w+\}|undefined|NaN/);
    }
  });

  it("is the same on every visit for the same day", () => {
    expect(JSON.stringify(demoCafe(TODAY, en).data.decisions)).toBe(JSON.stringify(demoCafe(TODAY, en).data.decisions));
  });
});

describe("loading Today for an owner", () => {
  it("reads the owner's own data and streams ideas separately", async () => {
    const { loadIdeas, loadToday } = await import("../src/lib/today/load");
    const r = await loadToday(memoryStore);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ sample: false, business: { name: "Kohvik Lumi" }, sales: { day: null, hasMenu: false }, decisions: { total: 0 }, activity: { available: true } });
    expect((await loadIdeas(memoryStore)).length).toBeGreaterThan(0);
  });
});
