import { planByTier, PLANS, type Plan } from "@/lib/plans";

export type PlanCapacityStatus = "ok" | "approaching" | "at_limit" | "unlimited";

export type PlanCapacityResult = {
  plan: Plan;
  used: number;
  limit: number | null;
  percent: number | null;
  remaining: number | null;
  status: PlanCapacityStatus;
  shouldPrompt: boolean;
  nextPlan: Plan | null;
  headline: string;
  detail: string;
};

export const CAPACITY_WARN_PERCENT = 80;

export function nextPlanForTier(tier: Plan["tier"]): Plan | null {
  if (tier === "starter") return planByTier("growth");
  if (tier === "growth") return planByTier("scale");
  return null;
}

export function evaluatePlanCapacity(planTier: string | null | undefined, activeEmployeeCount: number): PlanCapacityResult {
  const plan = planByTier(planTier ?? "") ?? PLANS[0];
  const used = Math.max(0, Math.floor(Number.isFinite(activeEmployeeCount) ? activeEmployeeCount : 0));
  const limit = plan.employeeLimit;
  const nextPlan = nextPlanForTier(plan.tier);

  if (limit == null) {
    return {
      plan,
      used,
      limit: null,
      percent: null,
      remaining: null,
      status: "unlimited",
      shouldPrompt: false,
      nextPlan: null,
      headline: `${plan.name} plan · Unlimited employees`,
      detail: `${used} active team members on your workspace with no staff cap.`,
    };
  }

  const percent = Math.round((used / limit) * 100);
  const remaining = Math.max(0, limit - used);

  if (used >= limit) {
    const upgradeHint = nextPlan
      ? `Upgrade to ${nextPlan.name} ($${nextPlan.monthlyPrice}/mo, ${nextPlan.employeeLimit == null ? "unlimited employees" : `up to ${nextPlan.employeeLimit} employees`}) so you can add staff without payday disruption.`
      : "Review your plan in Billing to keep adding staff without payday disruption.";
    return {
      plan,
      used,
      limit,
      percent,
      remaining: 0,
      status: "at_limit",
      shouldPrompt: true,
      nextPlan,
      headline: `You've reached your ${plan.name} plan limit (${used}/${limit} employees)`,
      detail: upgradeHint,
    };
  }

  if (percent >= CAPACITY_WARN_PERCENT) {
    const upgradeHint = nextPlan
      ? `You have ${remaining} spot${remaining === 1 ? "" : "s"} left. Upgrade to ${nextPlan.name} ($${nextPlan.monthlyPrice}/mo) anytime so hiring never hits a payday wall.`
      : `You have ${remaining} spot${remaining === 1 ? "" : "s"} left on your current plan.`;
    return {
      plan,
      used,
      limit,
      percent,
      remaining,
      status: "approaching",
      shouldPrompt: true,
      nextPlan,
      headline: `Approaching your ${plan.name} plan capacity (${used}/${limit} employees · ${percent}%)`,
      detail: upgradeHint,
    };
  }

  return {
    plan,
    used,
    limit,
    percent,
    remaining,
    status: "ok",
    shouldPrompt: false,
    nextPlan,
    headline: `${plan.name} plan · ${used}/${limit} employees`,
    detail: `${remaining} employee spot${remaining === 1 ? "" : "s"} remaining on your current plan.`,
  };
}
