import { planForTeamSize } from "./savings-calculator";

export const COMPARE_MIN_HEADCOUNT = 1;
export const COMPARE_MAX_HEADCOUNT = 250;

/**
 * Illustrative legacy pricing models used only for comparison.
 * Round example figures, not any specific provider's published price.
 */
export const LEGACY_PROVIDERS = [
  { key: "typical_per_employee", label: "Typical per-employee payroll", baseFee: 40, perEmployeeFee: 6 },
  { key: "typical_per_employee_plus", label: "Typical per-employee payroll (full-service)", baseFee: 80, perEmployeeFee: 12 },
] as const;

export type LegacyProviderKey = (typeof LEGACY_PROVIDERS)[number]["key"];

export function clampCompareHeadcount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(parsed)) return COMPARE_MIN_HEADCOUNT;
  return Math.min(COMPARE_MAX_HEADCOUNT, Math.max(COMPARE_MIN_HEADCOUNT, Math.round(parsed)));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type ProviderComparison = {
  key: LegacyProviderKey;
  label: string;
  monthly: number;
  annual: number;
  monthlySavings: number;
  annualSavings: number;
  firstYearSavings: number;
};

export type HeadcountComparison = {
  headcount: number;
  planName: string;
  planTier: string;
  blossomMonthly: number;
  blossomAnnual: number;
  blossomFirstYear: number;
  providers: ProviderComparison[];
  bestMonthlySavings: number;
  bestAnnualSavings: number;
};

export function compareHeadcountPricing(headcountInput: unknown): HeadcountComparison {
  const headcount = clampCompareHeadcount(headcountInput);
  const plan = planForTeamSize(headcount);
  const blossomMonthly = plan.monthlyPrice;
  const blossomAnnual = round2(blossomMonthly * 12);
  // First month free: the first year bills 11 months.
  const blossomFirstYear = round2(blossomMonthly * 11);
  const providers: ProviderComparison[] = LEGACY_PROVIDERS.map((provider) => {
    const monthly = round2(provider.baseFee + provider.perEmployeeFee * headcount);
    const annual = round2(monthly * 12);
    return {
      key: provider.key,
      label: provider.label,
      monthly,
      annual,
      monthlySavings: round2(monthly - blossomMonthly),
      annualSavings: round2(annual - blossomAnnual),
      firstYearSavings: round2(annual - blossomFirstYear),
    };
  });
  return {
    headcount,
    planName: plan.name,
    planTier: plan.tier,
    blossomMonthly,
    blossomAnnual,
    blossomFirstYear,
    providers,
    bestMonthlySavings: Math.max(...providers.map((p) => p.monthlySavings)),
    bestAnnualSavings: Math.max(...providers.map((p) => p.annualSavings)),
  };
}
