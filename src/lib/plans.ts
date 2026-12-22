export type PlanTier = "starter" | "growth" | "scale";

export type Plan = {
  tier: PlanTier;
  name: string;
  employeeLimit: number | null;
  monthlyPrice: number;
  annualPrice: number;
  summary: string;
};

export const PLANS: Plan[] = [
  {
    tier: "starter",
    name: "Starter",
    employeeLimit: 15,
    monthlyPrice: 49,
    annualPrice: 490,
    summary: "Scheduling, timesheets, payroll, pay stubs, and HR.",
  },
  {
    tier: "growth",
    name: "Growth",
    employeeLimit: 50,
    monthlyPrice: 99,
    annualPrice: 990,
    summary: "The full employer payroll service for a growing team.",
  },
  {
    tier: "scale",
    name: "Scale",
    employeeLimit: null,
    monthlyPrice: 199,
    annualPrice: 1990,
    summary: "The full employer payroll service with no staff cap.",
  },
];

export const LAUNCH_START = "2026-12-21";
export const LAUNCH_END = "2026-12-26";
export const LAUNCH_DISCOUNT_PERCENT = 50;

export function planByTier(tier: string): Plan | null {
  return PLANS.find((plan) => plan.tier === tier) ?? null;
}

export function planEmployeeLimitLabel(plan: Pick<Plan, "employeeLimit">): string {
  if (plan.employeeLimit == null) return "Unlimited employees";
  return `Up to ${plan.employeeLimit} employees`;
}

/** Automatic unbadged holiday discount is off. Manual promo codes still work at checkout. */
export function launchOfferActive(now = new Date()): boolean {
  void now;
  return false;
}

export function launchPrice(monthlyPrice: number): number {
  return Math.round(monthlyPrice * (100 - LAUNCH_DISCOUNT_PERCENT)) / 100;
}

export function formatPlanPrice(monthlyPrice: number): string {
  const fractionDigits = Number.isInteger(monthlyPrice) ? 0 : 2;
  return `$${monthlyPrice.toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`;
}
