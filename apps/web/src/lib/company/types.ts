/** Longest list of entries or reviews shown at once. */
export const LIST_LIMIT = 50;

export interface Company {
  id: string;
  name: string;
  currency: string;
}

export interface CompanyUsers {
  total: number;
  new30: number;
  active7: number;
  active30: number;
  setUp: number;
  /** Monday of each of the last 12 weeks, oldest first. */
  byWeek: Array<{ week: string; n: number }>;
  recent: Array<{ name: string | null; status: "onboarding" | "active" | "waitlist" | null; joined: string; lastActive: string | null }>;
}

export interface CompanyOverview {
  today: string;
  /** Null when no live source of user numbers is connected. */
  users: CompanyUsers | null;
  money: {
    entries: number;
    totalIn: number;
    totalOut: number;
    /** First day of each of the last 6 months, oldest first; the last one is this month. */
    byMonth: Array<{ month: string; in: number; out: number }>;
  };
  reviews: { count: number; average: number | null };
}

export interface MoneyEntry {
  id: string;
  day: string;
  direction: "in" | "out";
  amount: number;
  label: string;
}

export interface Review {
  id: string;
  origin: "app" | "manual";
  authorName: string | null;
  rating: number;
  body: string | null;
  createdOn: string;
}

export interface CompanyData {
  company: Company;
  /** Every company this user may open, for the switcher. */
  all: Company[];
  overview: CompanyOverview;
  money: MoneyEntry[];
  reviews: Review[];
  /** Invented numbers, shown only when the app runs without a database. */
  sample: boolean;
}
