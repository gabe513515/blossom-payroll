import { priceForInterval, type BillingInterval } from "./billing-interval";
import { PLANS, type Plan } from "./plans";
import { POS_ADDON_ANNUAL, POS_ADDON_MONTHLY } from "./pos-public";

export const TAGLINE = "Why spend more when you can pay less with Blossom Payroll?";

export const MAX_TEAM_SIZE = 500;

/**
 * Starting numbers for the illustrative per-employee comparison.
 * These are round example figures, not any specific provider's published price.
 * Visitors can change both numbers in the calculator.
 */
export const EXAMPLE_BASE_FEE = 45;
export const EXAMPLE_PER_PERSON_FEE = 6;

export function clampTeamSize(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(MAX_TEAM_SIZE, Math.max(1, Math.floor(parsed)));
}

export function clampFee(value: unknown, fallback: number): number {
  if (value === "" || value == null) return fallback;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(10000, Math.round(parsed * 100) / 100);
}

/** The smallest Blossom plan whose employee cap covers the team (Scale has no cap). */
export function planForTeamSize(teamSize: number): Plan {
  const size = clampTeamSize(teamSize);
  return PLANS.find((plan) => plan.employeeLimit == null || size <= plan.employeeLimit) ?? PLANS[PLANS.length - 1];
}

export function blossomCost(plan: Plan, interval: BillingInterval, includePos: boolean): number {
  const payroll = interval === "semimonthly" ? priceForInterval(plan.monthlyPrice, "semimonthly") : interval === "year" ? plan.annualPrice : plan.monthlyPrice;
  if (!includePos) return payroll;
  return payroll + (interval === "year" ? POS_ADDON_ANNUAL : priceForInterval(POS_ADDON_MONTHLY, interval === "semimonthly" ? "semimonthly" : "month"));
}

/** Illustrative monthly cost for a base fee plus a per-person fee. */
export function exampleProviderMonthly(teamSize: number, baseFee: number, perPersonFee: number): number {
  return Math.round((baseFee + perPersonFee * clampTeamSize(teamSize)) * 100) / 100;
}

export function exampleProviderCost(
  teamSize: number,
  baseFee: number,
  perPersonFee: number,
  interval: BillingInterval,
): number {
  const monthly = exampleProviderMonthly(teamSize, baseFee, perPersonFee);
  if (interval === "year") return Math.round(monthly * 12 * 100) / 100;
  if (interval === "semimonthly") return Math.round(((monthly * 12) / 26) * 100) / 100;
  return monthly;
}

export type SavingsEstimate = {
  plan: Plan;
  teamSize: number;
  interval: BillingInterval;
  includePos: boolean;
  blossom: number;
  example: number;
  difference: number;
  blossomMonthlyEquivalent: number;
};

export function estimateSavings(input: {
  teamSize: number;
  interval: BillingInterval;
  includePos: boolean;
  baseFee: number;
  perPersonFee: number;
}): SavingsEstimate {
  const teamSize = clampTeamSize(input.teamSize);
  const plan = planForTeamSize(teamSize);
  const blossom = blossomCost(plan, input.interval, input.includePos);
  const example = exampleProviderCost(teamSize, input.baseFee, input.perPersonFee, input.interval);
  return {
    plan,
    teamSize,
    interval: input.interval,
    includePos: input.includePos,
    blossom,
    example,
    difference: Math.round((example - blossom) * 100) / 100,
    blossomMonthlyEquivalent:
      input.interval === "year"
        ? Math.round((blossom / 12) * 100) / 100
        : input.interval === "semimonthly"
          ? Math.round(((blossom * 26) / 12) * 100) / 100
          : blossom,
  };
}

export function signupHref(plan: Plan, interval: BillingInterval, includePos: boolean): string {
  const params = new URLSearchParams({ plan: plan.tier, interval });
  if (includePos) params.set("bundle", "pos");
  return `/signup?${params.toString()}`;
}

export function formatMoney(value: number): string {
  const fractionDigits = Number.isInteger(value) ? 0 : 2;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits })}`;
}
