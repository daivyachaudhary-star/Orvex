import { describe, expect, it } from "vitest";
import { sales } from "@platform/engines";
import { buildBoard, partOfDay } from "../src/lib/sales/board";
import { toEngine } from "../src/lib/sales/insights";
import { addDays } from "../src/lib/sales/day";
import type { Offering, SalesRow } from "../src/lib/store/types";

const menu: Offering[] = [
  { id: "bun", name: "Bun", category: null, unitPrice: 3, madeAhead: true, position: 0 },
  { id: "latte", name: "Latte", category: null, unitPrice: null, madeAhead: false, position: 1 },
];
const today = "2026-12-21"; // a Monday
const row = (day: string, offeringId: string, sold: number, unsold: number | null = null): SalesRow => ({ day, offeringId, sold, unsold, origin: "manual", source: "user_provided" });

function board(rows: SalesRow[]) {
  const { products, entries } = toEngine(menu, rows);
  return buildBoard(menu, rows, today, sales.analyzeSales(products, entries, { forDay: addDays(today, 1) }));
}

describe("sales dashboard", () => {
  it("lists the last 7 days newest first, and an empty day is not recorded rather than zero", () => {
    const b = board([row(today, "bun", 10, 2), row(addDays(today, -2), "latte", 5)]);
    expect(b.recent.map((d) => d.day)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, -i)));
    expect(b.recent[0]).toMatchObject({ recorded: true, units: 10, revenue: 30 });
    expect(b.recent[1]).toMatchObject({ recorded: false, units: 0, revenue: null });
    // Only unpriced items sold: no revenue, not €0.
    expect(b.recent[2]).toMatchObject({ recorded: true, units: 5, revenue: null });
    expect(b.recordedRecent).toBe(2);
    expect(b.todayItems).toEqual([{ name: "Bun", sold: 10, unsold: 2 }]);
  });

  it("compares a day with the same weekday before, only with 2 or more of them", () => {
    const one = board([row(today, "bun", 12), row(addDays(today, -7), "bun", 10)]);
    expect(one.recent[0]!.vsUsual).toBeNull();
    const two = board([row(today, "bun", 12), row(addDays(today, -7), "bun", 10), row(addDays(today, -14), "bun", 10)]);
    expect(two.recent[0]!.usualUnits).toBe(10);
    expect(two.recent[0]!.vsUsual).toBeCloseTo(0.2);
    expect(two.notes[0]).toEqual({ kind: "vsUsual", day: today, diff: expect.closeTo(0.2) });
  });

  it("notes heavy leftovers and missing days, at most 3 notes, and does not count an empty today as missing", () => {
    const rows = Array.from({ length: 21 }, (_, i) => row(addDays(today, -i - 1), "bun", 6, 4)).filter((r) => r.day !== addDays(today, -3));
    const b = board(rows);
    expect(b.notes.find((n) => n.kind === "highWaste")).toEqual({ kind: "highWaste", name: "Bun", rate: 0.4 });
    expect(b.notes.find((n) => n.kind === "missing")).toEqual({ kind: "missing", n: 1 });
    expect(b.notes.length).toBeLessThanOrEqual(3);
  });

  it("greets by the business's local hour", () => {
    expect(partOfDay("Europe/Tallinn", new Date("2026-12-21T06:00:00Z"))).toBe("morning"); // 08:00
    expect(partOfDay("Europe/Tallinn", new Date("2026-12-21T12:00:00Z"))).toBe("afternoon");
    expect(partOfDay("Europe/Tallinn", new Date("2026-12-21T18:00:00Z"))).toBe("evening");
  });
});

describe("sales dashboard with nothing recorded", () => {
  it("shows 7 empty days and no notes", () => {
    const b = board([]);
    expect(b.recent.every((d) => !d.recorded)).toBe(true);
    expect(b.notes).toEqual([]);
    expect(b.recordedRecent).toBe(0);
  });
});
