/**
 * The demo café: a made-up small café in Tallinn with eight weeks of history, so someone can see the whole
 * app before typing in a single number. Every profile number is our labelled starting assumption; the sales,
 * decisions and activity are invented but realistic, and every prediction is a real engine run on those
 * numbers. Built fresh on every visit and never stored.
 */
import { sales as salesEngine } from "@platform/engines";
import type { Dict } from "@/i18n";
import type { ActivityEvent, ActivityDetail, ActivityActor, ActivitySource } from "../activity/types";
import { profitBand } from "../activity/log";
import { pinDecision } from "../decisions/record";
import { addDays, weeksBetween } from "../decisions/compare";
import type { Decision } from "../decisions/types";
import { runSampleScenario, sampleFacts, sampleSetup } from "../simulate/run";
import { presetsFor, type Preset } from "../simulate/scenario";
import type { Offering, SalesRow } from "../store/types";
import { buildDecisions, buildSales, buildSims, buildTomorrow, buildTrend, type TodayData } from "../today/build";

const WEEKS = 8;

export interface DemoCafe {
  data: TodayData;
  decisions: Decision[];
  events: ActivityEvent[];
}

const at = (day: string, time: string) => new Date(`${day}T${time}:00+02:00`).toISOString();

export function demoCafe(today: string, t: Dict): DemoCafe {
  const setup = sampleSetup(today);
  const names = t.sales.insights.sampleNames;
  const D = t.demo.decisions;

  // ---------------------------------------------------------------- sales: until yesterday (today isn't closed yet)
  const sample = salesEngine.sampleCafeSales(today, WEEKS);
  const menu: Offering[] = sample.products.map((p, i) => ({ id: p.id, name: names[p.id] ?? p.name, category: p.madeAhead ? "food" : "drink", unitPrice: p.unitPrice ?? null, unitCost: null, madeAhead: p.madeAhead, position: i }));
  const rows: SalesRow[] = sample.entries.map((e) => ({ day: e.day, offeringId: e.productId, sold: e.sold, unsold: e.unsold, origin: "manual", source: "user_provided" }));
  const insights = salesEngine.analyzeSales(
    menu.map((o) => ({ id: o.id, name: o.name, unitPrice: o.unitPrice, madeAhead: o.madeAhead })),
    sample.entries,
    { forDay: addDays(today, 1) },
  );

  // ---------------------------------------------------------------- decisions: real engine runs, pinned
  const presets = presetsFor(setup.today);
  const facts = sampleFacts(today).map((f) => ({ key: f.key, version: 1, id: `sample-${f.key}` }));
  const make = (pid: string, title: string, note: string, decidedOn: string, startsOn: string, checkInDays: number, id: string): Decision | null => {
    const p: Preset | undefined = presets.find((x) => x.id === pid);
    if (!p) return null;
    const draft = { kind: p.kind, changes: p.changes };
    const run = runSampleScenario(draft, title, today);
    if (!run.ok) return null;
    const nd = pinDecision(run.result, draft, { title, note, startsOn, checkInDays }, decidedOn, facts);
    return { ...nd, id, outcome: null, outcomeRecordedAt: null, createdAt: at(decidedOn, "10:20") };
  };

  const cut = make("staffAfternoonMinusOne", D.cut, D.cutNote, addDays(today, -51), addDays(today, -50), 30, "demo-cut");
  const drinks = make("priceDrinksPlus10", D.drinks, D.drinksNote, addDays(today, -33), addDays(today, -32), 30, "demo-drinks");
  const saturday = make("hoursSaturdayLonger", D.saturday, "", addDays(today, -12), addDays(today, -10), 30, "demo-saturday");

  // The afternoon cut was checked: the owner's real numbers came in a little under the likely values.
  if (cut) {
    const m = cut.prediction.metrics;
    const end = addDays(cut.startsOn, 30);
    const actual = {
      ...(m.revenue ? { revenue: Math.round(m.revenue.scenario.p50 * 0.97) } : {}),
      ...(m.labourCost ? { labourCost: Math.round(m.labourCost.scenario.p50 * 1.02) } : {}),
      ...(m.coversServed ? { coversServed: Math.round(m.coversServed.scenario.p50 * 0.96) } : {}),
    };
    cut.outcome = { periodStart: cut.startsOn, periodEnd: end, weeks: weeksBetween(cut.startsOn, end), actual, factIds: [] };
    cut.outcomeRecordedAt = at(addDays(end, 1), "09:30");
  }
  const decisions = [saturday, drinks, cut].filter((d): d is Decision => d !== null);

  // ---------------------------------------------------------------- activity: what the owner did, newest first
  const ev: Array<[string, ActivitySource, ActivityDetail, ActivityActor?]> = [];
  const yesterday = addDays(today, -1);
  ev.push([at(yesterday, "21:40"), "user_provided", { kind: "sales_saved", days: [yesterday], rows: menu.length, via: "entry" }]);
  const plus5 = presets.find((p) => p.id === "priceAllPlus5");
  if (plus5) {
    const draft = { kind: plus5.kind, changes: plus5.changes };
    const r = runSampleScenario(draft, D.plus5Run, today);
    if (r.ok) ev.push([at(addDays(today, -2), "18:05"), "simulated", { kind: "simulation_run", name: D.plus5Run, scenarioKind: draft.kind, draft, verdict: r.result.verdict, profit: profitBand(r.result) }]);
  }
  for (const d of decisions) {
    const run = runSampleScenario(d.scenario.draft, d.title, today);
    if (run.ok) ev.push([at(d.decidedOn, "10:12"), "simulated", { kind: "simulation_run", name: d.title, scenarioKind: d.kind, draft: d.scenario.draft, verdict: run.result.verdict, profit: profitBand(run.result) }]);
    const p = d.prediction.metrics.operatingProfit?.delta;
    ev.push([d.createdAt, "simulated", { kind: "decision_recorded", decisionId: d.id, title: d.title, checkInOn: d.checkInOn, profit: p ? { p10: Math.round(p.p10), p50: Math.round(p.p50), p90: Math.round(p.p90), chanceUp: p.probabilityPositive } : null }, d.id === "demo-drinks" ? "chronos" : "owner"]);
  }
  if (cut?.outcome) {
    const checked = buildDecisions([cut], today).checked[0];
    if (checked) ev.push([cut.outcomeRecordedAt!, "user_provided", { kind: "check_in_recorded", decisionId: cut.id, title: cut.title, inside: checked.inside, total: checked.total }]);
  }
  if (drinks) ev.push([at(drinks.startsOn, "07:45"), "user_provided", { kind: "price_changed", item: names["sample-latte"] ?? "Latte", from: 3.9, to: 4.3 }]);
  ev.push([at(addDays(today, -44), "20:10"), "user_provided", { kind: "fact_edited", key: "staff_hourly_cost", from: sampleFacts(today).find((f) => f.key === "staff_hourly_cost")?.value ?? null, to: 15, fromSource: "default" }]);
  ev.push([at(addDays(today, -56), "19:30"), "user_provided", { kind: "menu_saved", added: menu.map((o) => o.name), removed: [] }]);

  const events: ActivityEvent[] = ev
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([createdAt, source, detail, actor], i) => ({ id: `demo-ev-${i}`, kind: detail.kind, actor: actor ?? "owner", source, detail, createdAt }));

  const byId = new Map(menu.map((o) => [o.id, o]));
  return {
    decisions,
    events,
    data: {
      business: { name: t.demo.name, currency: setup.business.currency },
      today,
      sample: true,
      sales: buildSales(menu, byId, rows, today),
      tomorrow: buildTomorrow(insights),
      decisions: buildDecisions(decisions, today),
      sims: buildSims(events),
      activity: { events: events.slice(0, 6), available: true },
      trend: buildTrend(byId, rows, today),
    },
  };
}
