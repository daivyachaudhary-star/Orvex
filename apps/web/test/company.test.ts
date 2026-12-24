import { describe, expect, it } from "vitest";
import { parseMoney, parseReview } from "../src/lib/company/input";
import { dueInBrowser, mayAskOn, nextAsk, oldEnough, readAsk } from "../src/lib/company/ask";
import { niceTop } from "../src/components/company/column-chart";

const DAY = 86_400_000;
const ok = { day: "2026-12-24", direction: "out", amount: "12,50", label: " Hosting " };

describe("company dashboard forms", () => {
  it("reads an entry, with a comma or a point", () => {
    expect(parseMoney(ok, "2026-12-24")).toEqual({ day: "2026-12-24", direction: "out", amount: 12.5, label: "Hosting" });
    expect(parseMoney({ ...ok, amount: "1 250.00" }, "2026-12-24")?.amount).toBe(1250);
  });
  it("refuses what it can't be sure about", () => {
    for (const bad of [{ amount: "0" }, { amount: "-5" }, { amount: "1,250.00" }, { amount: "" }, { amount: "1e5" }, { day: "2026-12-25" }, { day: "2026-02-30" }, { day: "x" }, { label: " " }, { direction: "both" }])
      expect(parseMoney({ ...ok, ...bad }, "2026-12-24"), JSON.stringify(bad)).toBeNull();
  });
  it("needs a whole rating from 1 to 5", () => {
    expect(parseReview({ rating: "4", body: "  " })).toEqual({ rating: 4, body: null, name: null });
    for (const rating of [undefined, "0", "6", "3.5", "x"]) expect(parseReview({ rating })).toBeNull();
  });
});

describe("asking for a review", () => {
  it("asks, then waits 4 days, and stops for good on 'don't ask again'", () => {
    const now = 1_000 * DAY;
    expect(dueInBrowser(readAsk(null), now)).toBe(true);
    const saved = readAsk(nextAsk(now));
    expect(dueInBrowser(saved, now + 4 * DAY - 1)).toBe(false);
    expect(dueInBrowser(saved, now + 4 * DAY)).toBe(true);
    expect(dueInBrowser(readAsk("never"), now + 999 * DAY)).toBe(false);
    expect(dueInBrowser(readAsk("garbage"), now)).toBe(true);
  });
  it("leaves new users alone for 4 days", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(oldEnough("2026-12-21T12:00:00Z", now)).toBe(false);
    expect(oldEnough("2026-12-20T12:00:00Z", now)).toBe(true);
  });
  it("only on the owner's own screens", () => {
    expect(mayAskOn("/today")).toBe(true);
    expect(mayAskOn("/decisions/1")).toBe(true);
    for (const p of ["/", "/login", "/onboarding", "/legal/accept", "/sample", "/company"]) expect(mayAskOn(p), p).toBe(false);
  });
});

describe("chart scale", () => {
  it("covers the largest value with a few round whole steps", () => {
    for (const max of [0, 1, 3, 5, 7, 11, 195, 1234, 99999]) {
      const { top, step } = niceTop(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(Number.isInteger(step)).toBe(true);
      expect(top / step).toBeLessThanOrEqual(4);
    }
  });
});
