/**
 * Turns the engine's English audit texts (bases, warnings) into codes the screens can translate.
 * Anything not recognised is shown as stored, so nothing is ever hidden.
 */
import { cafeHourly, type Warning } from "@platform/engines";
import { NET_SPEND_BASIS_RE, OWN_DEMAND_BASIS, PRICE_TEST_BASIS_RE, RENT_PLUS_OTHER_BASIS, WEEKLY_FIXED_BASIS, basisCode } from "../onboarding/cafe";

export type BasisCode =
  | "placeholder"
  | "vatEE"
  | "vatEU"
  | "dayShape"
  | "demandOwn"
  | "fixedWeekly"
  | "rentPlusOther"
  | "spendNetAssumedVat"
  | "spendNetOwnVat"
  | "foodCostShare"
  | "coversPerStaffHour"
  | "closedHourRecapture"
  | "newHourDemandFactor"
  | "runningCostPerOpenHour"
  | "waitPatienceMinutes"
  | "slowServiceLoss"
  | "hourlyNoiseCv"
  | "minStaffWhenOpen"
  | "demandLevelVerified"
  | "demandLevelEstimated"
  | "priceElasticity"
  | "priceTestOwn"
  | "ownerHourValue";

const ENGINE_DEFAULT_CODES = [
  "foodCostShare",
  "coversPerStaffHour",
  "closedHourRecapture",
  "newHourDemandFactor",
  "runningCostPerOpenHour",
  "waitPatienceMinutes",
  "slowServiceLoss",
  "hourlyNoiseCv",
  "minStaffWhenOpen",
  "demandLevelVerified",
  "demandLevelEstimated",
  "priceElasticity",
  "ownerHourValue",
] as const;

export function explainBasis(basis: string | undefined): { code: BasisCode; values: Record<string, string | number> } | null {
  if (!basis) return null;
  const onboarding = basisCode(basis);
  if (onboarding) return { code: onboarding, values: {} };
  if (basis === OWN_DEMAND_BASIS) return { code: "demandOwn", values: {} };
  if (basis === WEEKLY_FIXED_BASIS) return { code: "fixedWeekly", values: {} };
  if (basis === RENT_PLUS_OTHER_BASIS) return { code: "rentPlusOther", values: {} };
  const spend = NET_SPEND_BASIS_RE.exec(basis);
  if (spend) return { code: spend[2] === "assumed" ? "spendNetAssumedVat" : "spendNetOwnVat", values: { vat: spend[1]! } };
  const test = PRICE_TEST_BASIS_RE.exec(basis);
  if (test) return { code: "priceTestOwn", values: { p: test[1]!, q: test[2]! } };
  for (const k of ENGINE_DEFAULT_CODES) if (cafeHourly.DEFAULTS[k].basis === basis) return { code: k, values: {} };
  return null;
}
