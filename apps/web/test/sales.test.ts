import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { parseSalesCsv, parseDay } from "../src/lib/sales/csv";
import { importSales, planImport } from "../src/lib/sales/ingest";
import { saveDay } from "../src/lib/sales/entry";
import { saveMenu } from "../src/lib/sales/menu";
import { computeInsights } from "../src/lib/sales/insights";
import { loadSampleSales } from "../src/lib/sales/demo";
import { getEntryMode, setEntryMode } from "../src/lib/sales/mode";
import { todayIn } from "../src/lib/sales/day";

const base = {
  businessName: "Kohvik Lumi", region: "EE", city: "Tallinn", openingHours: null, customersPerDay: null, avgSpendGross: null, revenueMonthlyGross: null,
  staffOnShift: null, staffHourlyCost: null, fixedCostsMonthly: null, foodCostPercent: null, goals: [],
};

async function cafe(menu?: unknown[]) {
  const res = await completeCafeOnboarding(memoryStore, { ...base, ...(menu ? { menu } : {}) }, "2026-12-11");
  expect(res).toEqual({ ok: true });
  return (await memoryStore.getMyBusiness())!;
}

beforeEach(() => resetMemoryStore());

describe("menu", () => {
  it("is saved from sign-up, and sign-up works without one", async () => {
    const biz = await cafe([
      { name: "Latte", unitPrice: 3.9, madeAhead: false, category: "drink" },
      { name: "Kaneelisai", unitPrice: 3.2, unitCost: 0.9, madeAhead: true, category: "food" },
    ]);
    expect((await memoryStore.offerings(biz.id)).map((o) => o.name)).toEqual(["Latte", "Kaneelisai"]);
    resetMemoryStore();
    const b2 = await cafe();
    expect(await memoryStore.offerings(b2.id)).toEqual([]);
  });

  it("updates, adds and archives in one save, keeping sales of archived items", async () => {
    const biz = await cafe([{ name: "Bun", unitPrice: 3, madeAhead: true, category: null }]);
    const [bun] = await memoryStore.offerings(biz.id);
    await memoryStore.upsertSales(biz.id, [{ day: "2026-12-10", offeringId: bun!.id, sold: 5, unsold: 1 }], "manual");
    const res = await saveMenu(memoryStore, biz.id, [{ name: "Croissant", unitPrice: 2.8, madeAhead: true, category: null }]);
    expect(res.ok && res.menu.map((o) => o.name)).toEqual(["Croissant"]);
    expect(await memoryStore.sales(biz.id, "2026-12-01", "2026-12-31")).toHaveLength(1);
  });

  it("refuses duplicate names and bad prices", async () => {
    const biz = await cafe();
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: 2.5, madeAhead: false, category: null }, { name: " tea ", unitPrice: 2.5, madeAhead: false, category: null }])).toEqual({ ok: false, error: "duplicate" });
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: -1, madeAhead: false, category: null }])).toEqual({ ok: false, error: "invalid" });
  });

  it("requires a price on every item and keeps an optional ingredient cost", async () => {
    const biz = await cafe();
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: null, madeAhead: false, category: null }])).toEqual({ ok: false, error: "invalid" });
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", madeAhead: false, category: null }])).toEqual({ ok: false, error: "invalid" });
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: 0, madeAhead: false, category: null }])).toEqual({ ok: false, error: "invalid" });
    expect(await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: 2.5, unitCost: -1, madeAhead: false, category: null }])).toEqual({ ok: false, error: "invalid" });
    const res = await saveMenu(memoryStore, biz.id, [{ name: "Tea", unitPrice: 2.5, unitCost: 0.3, madeAhead: false, category: null }, { name: "Bun", unitPrice: 3, madeAhead: true, category: null }]);
    expect(res.ok && res.menu.map((o) => [o.name, o.unitPrice, o.unitCost])).toEqual([["Tea", 2.5, 0.3], ["Bun", 3, null]]);
  });
});

describe("end-of-day entry", () => {
  it("saves a day, replaces it on re-save, and ignores leftovers for made-to-order items", async () => {
    const biz = await cafe([
      { name: "Latte", unitPrice: 3.9, madeAhead: false, category: null },
      { name: "Bun", unitPrice: 3, madeAhead: true, category: null },
    ]);
    const [latte, bun] = await memoryStore.offerings(biz.id);
    const row = (sold: number) => ({ day: "2026-12-10", rows: [{ offeringId: latte!.id, sold, unsold: 4 }, { offeringId: bun!.id, sold: 12, unsold: 0 }] });
    expect(await saveDay(memoryStore, biz.id, "2026-12-11", row(40))).toEqual({ ok: true });
    expect(await saveDay(memoryStore, biz.id, "2026-12-11", row(42))).toEqual({ ok: true });
    const rows = await memoryStore.sales(biz.id, "2026-12-10", "2026-12-10");
    expect(rows.find((r) => r.offeringId === latte!.id)).toMatchObject({ sold: 42, unsold: null, source: "user_provided", origin: "manual" });
    expect(rows.find((r) => r.offeringId === bun!.id)).toMatchObject({ sold: 12, unsold: 0 });
  });

  it("refuses future days, fractions and products from elsewhere", async () => {
    const biz = await cafe([{ name: "Bun", unitPrice: 3, madeAhead: true, category: null }]);
    const [bun] = await memoryStore.offerings(biz.id);
    expect(await saveDay(memoryStore, biz.id, "2026-12-11", { day: "2026-12-12", rows: [{ offeringId: bun!.id, sold: 1, unsold: null }] })).toEqual({ ok: false, error: "future" });
    expect(await saveDay(memoryStore, biz.id, "2026-12-11", { day: "2026-12-10", rows: [{ offeringId: bun!.id, sold: 1.5, unsold: null }] })).toEqual({ ok: false, error: "invalid" });
    expect(await saveDay(memoryStore, biz.id, "2026-12-11", { day: "2026-12-10", rows: [{ offeringId: "nope", sold: 1, unsold: null }] })).toEqual({ ok: false, error: "invalid" });
  });
});

describe("with each sale", () => {
  it("adds taps to today's total, undo subtracts, and the end-of-day screen can still correct it", async () => {
    const biz = await cafe([{ name: "Latte", unitPrice: 3.9, madeAhead: false, category: null }]);
    const [latte] = await memoryStore.offerings(biz.id);
    expect(await memoryStore.recordSale(biz.id, latte!.id, 1)).toBe(1);
    expect(await memoryStore.recordSale(biz.id, latte!.id, 1)).toBe(2);
    expect(await memoryStore.recordSale(biz.id, latte!.id, -1)).toBe(1);
    const today = todayIn(biz.timezone);
    await saveDay(memoryStore, biz.id, today, { day: today, rows: [{ offeringId: latte!.id, sold: 30, unsold: null }] });
    expect((await memoryStore.sales(biz.id, today, today))[0]!.sold).toBe(30);
  });

  it("remembers the chosen entry mode (end of day by default)", async () => {
    const biz = await cafe();
    expect(await getEntryMode(memoryStore, biz.id)).toBe("end_of_day");
    await setEntryMode(memoryStore, biz.id, "per_sale", "2026-12-11");
    expect(await getEntryMode(memoryStore, biz.id)).toBe("per_sale");
  });
});

describe("CSV from a till", () => {
  it("reads Estonian headers, semicolons, dd.mm.yyyy dates and adds up repeated lines", () => {
    const r = parseSalesCsv("﻿Kuupäev;Toode;Kogus;Jääk\r\n11.12.2026;Kaneelisai;10;2\n11.12.2026;Kaneelisai;5;1\n11.12.2026;Latte;40;\n");
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      { day: "2026-12-11", name: "Kaneelisai", sold: 15, unsold: 3 },
      { day: "2026-12-11", name: "Latte", sold: 40, unsold: null },
    ]);
  });

  it("reads Russian and English headers with quoted commas", () => {
    expect(parseSalesCsv('Дата,Товар,Продано\n2026-12-11,"Суп, дня",7').rows).toEqual([{ day: "2026-12-11", name: "Суп, дня", sold: 7, unsold: null }]);
    expect(parseSalesCsv("date\tproduct\tqty\tleftover\n2026-12-11\tBun\t3\t0").rows[0]).toEqual({ day: "2026-12-11", name: "Bun", sold: 3, unsold: 0 });
  });

  it("reports bad lines by number instead of guessing", () => {
    const r = parseSalesCsv("date;product;sold\n31.02.2026;Bun;3\n2026-12-11;;3\n2026-12-11;Bun;2,5\n2026-12-11;Bun;-1");
    expect(r.rows).toEqual([]);
    expect(r.problems).toEqual([
      { line: 2, code: "bad_date" },
      { line: 3, code: "no_product" },
      { line: 4, code: "bad_number" },
      { line: 5, code: "bad_number" },
    ]);
    expect(parseSalesCsv("a;b\n1;2").problems).toEqual([{ line: 0, code: "no_header" }]);
    expect(parseSalesCsv("").problems).toEqual([{ line: 0, code: "empty" }]);
    expect(parseDay("1.2.2026")).toBe("2026-02-01");
  });

  it("imports into the menu: matches names case-insensitively and adds new ones", async () => {
    const biz = await cafe([{ name: "Latte", unitPrice: 3.9, madeAhead: false, category: null }]);
    const rows = parseSalesCsv("date;product;sold;leftover\n10.12.2026;latte;50;\n10.12.2026;Pirukas;12;3").rows;
    expect(planImport(await memoryStore.offerings(biz.id), rows).newNames).toEqual(["Pirukas"]);
    expect(await importSales(memoryStore, biz.id, rows)).toEqual({ imported: 2, created: 1 });
    const menu = await memoryStore.offerings(biz.id);
    expect(menu.find((o) => o.name === "Pirukas")!.madeAhead).toBe(true);
    const saved = await memoryStore.sales(biz.id, "2026-12-10", "2026-12-10");
    expect(saved.every((r) => r.origin === "csv" && r.source === "user_provided")).toBe(true);
  });
});

describe("insights in the app", () => {
  it("demo sample data gives suggestions for tomorrow, labelled estimates", async () => {
    const biz = await cafe();
    await loadSampleSales(memoryStore, biz.id, "2026-12-11", {});
    const menu = await memoryStore.offerings(biz.id);
    const { insights } = await computeInsights(memoryStore, biz, menu, "2026-12-11");
    expect(insights.daysRecorded).toBe(35);
    expect(insights.forDay).toBe("2026-12-12");
    expect(insights.suggestions.length).toBeGreaterThan(0);
    expect(insights.suggestions.every((s) => s.status === "estimate" && s.source === "estimate")).toBe(true);
  });
});

describe("menu save before the unit_cost migration", () => {
  it("recognises a missing unit_cost column and nothing else", async () => {
    const { missingCostColumn } = await import("../src/lib/store/cost-column");
    expect(missingCostColumn({ code: "PGRST204", message: "Could not find the 'unit_cost' column of 'offering' in the schema cache" })).toBe(true);
    expect(missingCostColumn({ code: "42703", message: 'column "unit_cost" of relation "offering" does not exist' })).toBe(true);
    expect(missingCostColumn({ code: "23505", message: "duplicate key" })).toBe(false);
  });
});
