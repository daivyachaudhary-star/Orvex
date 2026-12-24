/** Reads the dashboard's two forms. Pure: returns null when something is missing or out of range. */
export interface MoneyInput {
  day: string;
  direction: "in" | "out";
  amount: number;
  label: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseMoney(raw: Record<string, unknown>, today: string): MoneyInput | null {
  const day = text(raw.day, 10);
  const label = text(raw.label, 120);
  // "12,50" is how amounts are typed in Estonia and Russia. Anything ambiguous, like "1,250.00", is refused.
  const typed = text(raw.amount, 20).replace(/[\s\u00a0]/g, "").replace(",", ".");
  const amount = /^\d+(\.\d{1,2})?$/.test(typed) ? Number(typed) : NaN;
  const real = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  if (!real || day < "2000-01-01" || day > today) return null;
  if (raw.direction !== "in" && raw.direction !== "out") return null;
  if (!label || !(amount > 0) || amount >= 1e10) return null;
  return { day, direction: raw.direction, amount, label };
}

export function parseReview(raw: Record<string, unknown>): { rating: number; body: string | null; name: string | null } | null {
  const rating = Number(raw.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  return { rating, body: text(raw.body, 2000) || null, name: text(raw.name, 120) || null };
}
