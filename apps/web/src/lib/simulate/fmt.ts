/** Number formatting for simulation and decision screens. Client- and server-safe. */
import { LOCALE, type Lang } from "@/i18n";

export type MetricKind = "money" | "count" | "share" | "hours" | "multiplier" | "elasticity";

export function makeFmt(lang: Lang, currency: string) {
  const locale = LOCALE[lang];
  const num = (n: number, dp = 0) => n.toLocaleString(locale, { maximumFractionDigits: dp });
  const money = (n: number, signed = false) => {
    const abs = Math.abs(n);
    const s = abs.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: abs < 100 ? 2 : 0, minimumFractionDigits: abs < 100 && !Number.isInteger(abs) ? 2 : 0 });
    return n < 0 ? `−${s}` : signed && n > 0 ? `+${s}` : s;
  };
  const pct = (n: number, signed = false) => `${n < 0 ? "−" : signed && n > 0 ? "+" : ""}${num(Math.abs(n) * 100, 1)}%`;
  const signedNum = (n: number, dp = 0) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${num(Math.abs(n), dp)}`;
  const byKind = (kind: MetricKind, n: number, signed = false) =>
    kind === "elasticity" ? `${n < 0 ? "−" : ""}${num(Math.abs(n), 2)}` : kind === "money" ? money(n, signed) : kind === "share" ? pct(n, signed) : kind === "multiplier" ? `×${num(n, 2)}` : signed ? signedNum(n) : num(n);
  return { num, money, pct, byKind };
}

export type Fmt = ReturnType<typeof makeFmt>;

/** How each assumption's value is written. */
export const ASSUMPTION_KIND: Record<string, MetricKind> = {
  priceElasticity: "elasticity",
  priceSalesShare: "share",
  demandLevel: "multiplier",
  avgTicketNet: "money",
  foodCostShare: "share",
  coversPerStaffHour: "count",
  closedHourRecapture: "share",
  newHourDemandFactor: "share",
  runningCostPerOpenHour: "money",
  waitPatienceMinutes: "count",
  slowServiceLoss: "share",
  hourlyNoiseCv: "share",
  staffHourlyCost: "money",
  fixedCostsWeekly: "money",
  minStaffWhenOpen: "count",
  ownerHourValue: "money",
};
