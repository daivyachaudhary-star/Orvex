import type { CompanyData } from "./types";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Invented numbers for demo mode (no database), so the page can be looked at. Never shown on the live site. */
export function sampleCompany(now = new Date()): CompanyData {
  const today = iso(now);
  const back = (days: number) => iso(new Date(Date.parse(today) - days * 86_400_000));
  const monday = back((new Date(today).getUTCDay() + 6) % 7);
  const week = (n: number) => iso(new Date(Date.parse(monday) - n * 7 * 86_400_000));
  const month = (n: number) => iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1)));
  const signups = [0, 0, 1, 0, 2, 1, 1, 3, 2, 4, 3, 5];
  const money: Array<[number, number]> = [[0, 12], [0, 12], [39, 32], [78, 32], [117, 145], [195, 52]];
  const company = { id: "sample", name: "Orvex", currency: "EUR" };
  return {
    company,
    all: [company],
    sample: true,
    overview: {
      today,
      users: {
        total: 22, new30: 14, active7: 9, active30: 16, setUp: 15,
        byWeek: signups.map((n, i) => ({ week: week(11 - i), n })),
        recent: [
          { name: "Sample café A", status: "active", joined: back(1), lastActive: today },
          { name: "Sample café B", status: "onboarding", joined: back(2), lastActive: null },
          { name: "Sample bakery C", status: "active", joined: back(5), lastActive: back(1) },
          { name: null, status: null, joined: back(6), lastActive: null },
        ],
      },
      money: {
        entries: 17,
        totalIn: money.reduce((s, m) => s + m[0], 0),
        totalOut: money.reduce((s, m) => s + m[1], 0),
        byMonth: money.map(([i, o], k) => ({ month: month(5 - k), in: i, out: o })),
      },
      reviews: { count: 3, average: 4.3 },
    },
    money: [
      { id: "1", day: today, direction: "in", amount: 195, label: "Subscriptions (5 × €39)" },
      { id: "2", day: today, direction: "out", amount: 20, label: "Hosting" },
      { id: "3", day: today, direction: "out", amount: 32, label: "Email and domain" },
    ],
    reviews: [
      { id: "1", origin: "app", authorName: "Sample café A", rating: 5, body: "Example text: seeing the quiet hours helped me plan the rota.", createdOn: back(3) },
      { id: "2", origin: "app", authorName: "Sample bakery C", rating: 3, body: "Example text: setting up the menu took too long.", createdOn: back(8) },
      { id: "3", origin: "manual", authorName: "Told in person", rating: 5, body: null, createdOn: back(12) },
    ],
  };
}
