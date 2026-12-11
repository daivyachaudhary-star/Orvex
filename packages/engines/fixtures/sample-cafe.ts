/**
 * FICTIONAL sample café for tests and demos. Not a real business.
 * Numbers are tagged as if the owner typed them, so the provenance paths get exercised.
 */
import type { z } from "zod";
import type { CafeInputSchema, CafeScenarioSchema } from "../src/engines/cafe-hourly/schema";

type In = z.input<typeof CafeInputSchema>;
type Sc = z.input<typeof CafeScenarioSchema>;

const curve = (from: number, covers: number[]): number[] => {
  const out = new Array<number>(24).fill(0);
  covers.forEach((c, i) => (out[from + i] = c));
  return out;
};

const owner = { source: "user_provided" as const, basis: "Fictional sample owner estimate", asOf: "2026-12-11" };

export const sampleCafe: In = {
  business: { name: "Sample Café (fictional)", currency: "EUR", timezone: "Europe/Tallinn" },
  openingHours: {
    ...owner,
    value: [
      { days: ["mon", "tue", "wed", "thu", "fri"], open: 7, close: 18 },
      { days: ["sat"], open: 9, close: 17 },
      { days: ["sun"], open: 10, close: 16 },
    ],
  },
  demand: [
    { ...owner, days: ["mon", "tue", "wed", "thu", "fri"], coversByHour: curve(7, [8, 22, 18, 12, 14, 28, 24, 12, 10, 9, 6]) },
    { ...owner, days: ["sat"], coversByHour: curve(9, [15, 25, 28, 30, 26, 20, 16, 10]) },
    { ...owner, days: ["sun"], coversByHour: curve(10, [18, 24, 26, 22, 16, 10]) },
  ],
  staffing: {
    ...owner,
    value: [
      { days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 7, toHour: 18, staff: 2 },
      { days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 12, toHour: 14, staff: 3 },
      { days: ["sat"], fromHour: 9, toHour: 17, staff: 2 },
      { days: ["sat"], fromHour: 11, toHour: 14, staff: 3 },
      { days: ["sun"], fromHour: 10, toHour: 16, staff: 2 },
    ],
  },
  avgTicketNet: { ...owner, value: { low: 6.2, mode: 6.8, high: 7.5 } },
  staffHourlyCost: { ...owner, value: 13.5 },
  fixedCostsWeekly: { ...owner, value: 1150 },
};

export const scenarios = {
  baseline: { name: "No change", changes: [] } satisfies Sc,
  closeWeekdaysAt17: {
    name: "Close weekdays at 17:00",
    changes: [{ kind: "set_hours", days: ["mon", "tue", "wed", "thu", "fri"], open: 7, close: 17 }],
  } satisfies Sc,
  oneStaffWeekdayAfternoons: {
    name: "One person on weekday afternoons 15–18",
    changes: [{ kind: "set_staff", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 15, toHour: 18, staff: 1 }],
  } satisfies Sc,
  sundayUntil17: {
    name: "Open Sunday until 17:00",
    changes: [{ kind: "set_hours", days: ["sun"], open: 10, close: 17 }],
  } satisfies Sc,
};
