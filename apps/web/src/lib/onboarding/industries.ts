import type { EconomicModel } from "@platform/engines";

export interface Industry {
  id: string;
  label: string;
  hint: string;
  /** Engine family this industry will use. Null until we know. */
  economicModel: EconomicModel | null;
  /** True when onboarding and simulations exist for it. */
  available: boolean;
}

/** Order = order shown. Add an industry here; the database needs no change. */
export const INDUSTRIES: Industry[] = [
  { id: "cafe_restaurant", label: "Café, bakery or restaurant", hint: "Food and drink served on site or to take away", economicModel: "capacity_service", available: true },
  { id: "retail", label: "Shop", hint: "Physical products sold in a store", economicModel: "unit_retail", available: false },
  { id: "salon_beauty", label: "Salon, barber or beauty", hint: "Appointments and chairs", economicModel: "capacity_service", available: false },
  { id: "fitness", label: "Gym or fitness studio", hint: "Memberships and classes", economicModel: "subscription", available: false },
  { id: "services", label: "Agency or professional services", hint: "Billable hours and projects", economicModel: "project_hourly", available: false },
  { id: "online", label: "Online shop or software", hint: "Orders or subscriptions online", economicModel: null, available: false },
  { id: "other", label: "Something else", hint: "Tell us and we'll keep you posted", economicModel: null, available: false },
];

export function findIndustry(id: string): Industry | undefined {
  return INDUSTRIES.find((i) => i.id === id);
}
