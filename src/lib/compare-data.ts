import { priceForInterval, type BillingInterval } from "./billing-interval";
import { PLANS, type Plan } from "./plans";

export type CompetitorPricing = {
  id: string;
  name: string;
  pricingModel: string;
  baseMonthly: number;
  perPersonMonthly: number;
  salesCallRequired: string;
  timeClockAndScheduling: string;
  posOption: string;
  taxFilingNote: string;
  note: string;
};

export const COMPETITORS: CompetitorPricing[] = [
  {
    id: "entry-tier",
    name: "Typical per-employee payroll (entry tier)",
    pricingModel: "Illustrative $49 base + $6/person/mo",
    baseMonthly: 49,
    perPersonMonthly: 6,
    salesCallRequired: "No",
    timeClockAndScheduling: "Extra tier or add-on",
    posOption: "None built-in",
    taxFilingNote: "Often includes automated tax filing",
    note: "Illustrative entry-tier estimate using a common base-plus-per-employee model; costs climb with every hire.",
  },
  {
    id: "mid-tier",
    name: "Typical per-employee payroll (mid tier)",
    pricingModel: "Illustrative $50 base + $6/person/mo",
    baseMonthly: 50,
    perPersonMonthly: 6,
    salesCallRequired: "No",
    timeClockAndScheduling: "Separate paid time-tracking add-on",
    posOption: "None built-in",
    taxFilingNote: "Often includes automated tax filing",
    note: "Per-person fees plus extra cost if you want mobile time tracking and scheduling.",
  },
  {
    id: "pos-ecosystem",
    name: "Separate third-party POS systems (with payroll add-on)",
    pricingModel: "Illustrative $35 base + $6/person/mo",
    baseMonthly: 35,
    perPersonMonthly: 6,
    salesCallRequired: "No",
    timeClockAndScheduling: "Paid scheduling add-on for full scheduling",
    posOption: "Separate POS ecosystem",
    taxFilingNote: "Often includes automated tax filing",
    note: "Low base fee, but per-person charges add up quickly past 10 to 15 employees.",
  },
  {
    id: "enterprise",
    name: "Traditional enterprise payroll providers",
    pricingModel: "Quote only (illustrative ~$79 base + $4/person/mo)",
    baseMonthly: 79,
    perPersonMonthly: 4,
    salesCallRequired: "Yes, quote required",
    timeClockAndScheduling: "Paid add-on module",
    posOption: "None built-in",
    taxFilingNote: "Full-service tax filing often available",
    note: "Custom quotes, extra per-payroll-run or W-2 fees, and separate charges for timekeeping.",
  },
  {
    id: "full-service-tier",
    name: "Typical per-employee payroll (full-service tier)",
    pricingModel: "Quote only (illustrative ~$39 base + $5/person/mo)",
    baseMonthly: 39,
    perPersonMonthly: 5,
    salesCallRequired: "Yes, quote required",
    timeClockAndScheduling: "Paid add-on module",
    posOption: "None built-in",
    taxFilingNote: "Full-service tax filing often available",
    note: "Pricing is often quoted by sales reps and can bundle add-on fees for time and HR tools.",
  },
];

export type ComparisonFeatureRow = {
  feature: string;
  blossom: string;
  typical: string;
};

export const FEATURE_MATRIX: ComparisonFeatureRow[] = [
  {
    feature: "Monthly pricing structure",
    blossom: "Flat $49 (up to 15), $99 (up to 50), or $199 (unlimited)",
    typical: "Base fee plus $4 to $12 per employee every month",
  },
  {
    feature: "Annual discount",
    blossom: "10x monthly price (2 months free)",
    typical: "Rarely discounted on per-person fees",
  },
  {
    feature: "Setup fees & long-term contracts",
    blossom: "None. Cancel or change plans anytime.",
    typical: "Setup fees and annual commitments are common",
  },
  {
    feature: "Sales call required to sign up",
    blossom: "No. Create your company and run payroll the same day.",
    typical: "Enterprise and full-service providers often require a sales quote",
  },
  {
    feature: "Time clock with meals, breaks & location check",
    blossom: "Included in every payroll plan",
    typical: "Often sold as a separate paid add-on",
  },
  {
    feature: "Weekly scheduling with shift swaps & drops",
    blossom: "Included in every payroll plan",
    typical: "Usually a paid tier upgrade or third-party app",
  },
  {
    feature: "Offer letters, onboarding, I-9 & handbooks",
    blossom: "Included in every payroll plan",
    typical: "Split across HR add-on tiers",
  },
  {
    feature: "Printable pay stubs, CPA & NACHA/ACH exports",
    blossom: "Included with instant CSV and ACH downloads",
    typical: "Included or restricted by plan",
  },
  {
    feature: "Operations Templates Library",
    blossom: "Included (bin charts, checklists, temp logs, waste & reorder sheets)",
    typical: "Not included",
  },
  {
    feature: "Optional POS for cafes, bakeries & food shops",
    blossom: "Blossom POS add-on for $100/mo ($1,000/yr) with Bin Charts",
    typical: "Separate vendor or hardware lock-in",
  },
  {
    feature: "Payroll tax withholding & filing",
    blossom: "Calculates federal, state, SS & Medicare withholding estimates + CPA/W-2 summaries (your business or CPA files & pays; automated filing via Check not live yet)",
    typical: "Automated tax filing included on full-service plans at higher per-person cost",
  },
];

export function blossomPlanForHeadcount(employees: number): Plan {
  const count = Math.max(1, Math.round(employees));
  if (count <= 15) return PLANS[0];
  if (count <= 50) return PLANS[1];
  return PLANS[2];
}

export function estimateCompetitorCost(
  competitor: CompetitorPricing,
  employees: number,
  interval: BillingInterval,
): number {
  const count = Math.max(1, Math.round(employees));
  const monthly = competitor.baseMonthly + competitor.perPersonMonthly * count;
  if (interval === "year") return monthly * 12;
  if (interval === "semimonthly") return Math.round(((monthly * 12) / 26) * 100) / 100;
  return monthly;
}

export function blossomCost(employees: number, interval: BillingInterval): number {
  const plan = blossomPlanForHeadcount(employees);
  if (interval === "semimonthly") return priceForInterval(plan.monthlyPrice, "semimonthly");
  return interval === "year" ? plan.annualPrice : plan.monthlyPrice;
}
