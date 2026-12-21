import type { Range } from "@platform/engines";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { FactInput, MaybeRange } from "./facts";
import type { DayHours } from "./onboarding/cafe";

const isRange = (v: unknown): v is Range => typeof v === "object" && v !== null && "mode" in v;

export function makeFormatter(t: Dict, lang: Lang, currency: string) {
  const locale = LOCALE[lang];
  const num = (n: number, dp = 0) => n.toLocaleString(locale, { maximumFractionDigits: dp });
  const money = (n: number) => n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: n < 100 ? 2 : 0 });
  const pct = (n: number) => `${num(n * 100, 1)}%`;
  const signedPct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num(Math.abs(n) * 100, 1)}%`;
  const f = t.profile.format;

  const ranged = (v: MaybeRange, one: (n: number) => string) =>
    isRange(v) ? `${one(v.low)}–${one(v.high)} (${fill(f.likely, { v: one(v.mode) })})` : one(v);

  const hours = (h: DayHours) => (h === "closed" ? f.closed : `${h.open}:00–${h.close}:00`);

  function formatFact(fact: Pick<FactInput, "key" | "value">): string {
    const v = fact.value as any;
    switch (fact.key) {
      case "opening_hours":
        return `${f.weekdays} ${hours(v.weekday)} · ${f.sat} ${hours(v.saturday)} · ${f.sun} ${hours(v.sunday)}`;
      case "customers_per_day":
        return `${f.weekday} ${ranged(v.weekday, num)} · ${f.weekend} ${ranged(v.weekend, num)}`;
      case "staff_on_shift":
        return `${f.weekday} ${fill(f.people, { n: v.weekday })} · ${f.weekend} ${fill(f.people, { n: v.weekend })}`;
      case "avg_spend_gross":
      case "staff_hourly_cost":
      case "fixed_costs_monthly":
      case "revenue_monthly_gross":
      case "running_cost_per_open_hour":
      case "rent_monthly":
      case "other_fixed_costs_monthly":
      case "cash_reserves":
        return ranged(v, money);
      case "price_test":
        return fill(f.priceTest, { p: signedPct(v.priceChange), q: signedPct(v.itemsSoldChange) });
      case "covers_per_staff_hour":
        return ranged(v, (n) => fill(f.perStaffHour, { n: num(n, 1) }));
      case "wait_patience_minutes":
        return ranged(v, (n) => fill(f.minutes, { n: num(n, 1) }));
      case "vat_rate":
      case "food_cost_share":
      case "slow_service_loss":
        return ranged(v, pct);
      case "demand_day_shape":
        return f.dayShape;
      default:
        return typeof v === "number" ? num(v, 2) : JSON.stringify(v);
    }
  }

  return { formatFact, money, num };
}
