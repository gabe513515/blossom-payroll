import { PLANS, formatPlanPrice, planEmployeeLimitLabel } from "@/lib/plans";

/** Standard POS add-on price. Keep in sync with POS_ADDON_PRICE_CENTS in pos-billing. */
export const POS_ADDON_MONTHLY = 100;
export const POS_ADDON_ANNUAL = 1000;

export const POS_PUBLIC_TITLE = "Blossom POS add-on";
export const POS_PUBLIC_DESCRIPTION =
  "Blossom POS is a $100/month or $1,000/year add-on for register sales, profit and loss, and daily restock. Optional Bin Charts & Food Waste Control builds hourly prep pars from completed POS sales so food shops can stop over-prepping and track waste against profit. Pair it with a $49, $99, or $199 payroll plan. Cash sales can be recorded in the register. Card payments require Stripe setup.";

export const BIN_CHARTS_TITLE = "Bin Charts & Food Waste Control";
export const BIN_CHARTS_EYEBROW = "Optional for restaurants, cafes, bakeries, and food trucks";
export const BIN_CHARTS_SUMMARY =
  "Turn on Bin Charts and Blossom POS builds hourly prep pars from your completed sales. If POS sales average 4 sandwiches at 5 AM, your 5 AM bin par is 4 instead of prepping 15 and throwing away 11.";
export const BIN_CHARTS_PROFIT_POINTS = [
  {
    title: "Hourly pars from real sales",
    detail:
      "The chart averages completed item sales by hour and day of week, then recommends a build-to count for each open hour. Managers can add a safety buffer and print a kitchen sheet.",
  },
  {
    title: "Stop over-prepping",
    detail:
      "The prep log shows the recommended par beside the quantity the kitchen actually built, and flags over-prep when the kitchen builds more than the hour needs.",
  },
  {
    title: "Food cost variance vs profit",
    detail:
      "Waste quantity times item cost is added to theoretical food cost. Managers can compare theoretical food cost, actual food cost, waste dollars, and net profit after waste for today, 7 days, or 28 days.",
  },
] as const;

export const POS_FEATURES = [
  {
    title: "Register and receipts",
    detail:
      "Ring catalog items, apply a percent or dollar discount, add a tip, and keep a receipt number. Optional customer email can be stored with the sale.",
  },
  {
    title: "Cash sales",
    detail:
      "Cash sales can be recorded in Blossom POS and reduce on-hand stock. Refunds and voids can restore inventory.",
  },
  {
    title: "Card payments & Stripe Terminal readers",
    detail:
      "Card payments require Stripe setup for that merchant. After Stripe Connect onboarding is complete, take tap and chip payments on paired Stripe Terminal countertop readers (such as BBPOS WisePOS E or Stripe Reader S700) or via Stripe Checkout, with funds going to the merchant’s Stripe account.",
  },
  {
    title: "Thermal receipts, cash drawer & barcode scanner",
    detail:
      "Print formatted 80mm or 58mm thermal receipts from any browser or OS printer driver, send direct ESC/POS receipt and cash-drawer kick commands over WebSerial/WebUSB in supported desktop browsers, and scan SKUs straight into the cart with a USB barcode scanner.",
  },
  {
    title: "Catalog and stock",
    detail:
      "Track SKU, sale price, cost, quantity, par level, reorder point, and supplier. Managers can add, edit, archive, or seed sample products.",
  },
  {
    title: "Profit and loss",
    detail:
      "Managers can review today, 7-day, 30-day, or all-time gross revenue, cost of goods, margin, sales tax collected, refunds, payroll labor cost, and net profit, then export a CPA CSV.",
  },
  {
    title: "Daily restock",
    detail:
      "The restock sheet flags items at the reorder point or projected to run out within 3 days, suggests an order quantity, and records ordered and received stock.",
  },
  {
    title: "Optional Bin Charts & Food Waste Control",
    detail:
      "Food shops can opt in to hourly bin charts built from completed POS sales. Managers log prep and waste, then review food cost, including logged waste, against profit.",
  },
] as const;

export const POS_STEPS = [
  {
    title: "Create the company",
    detail: "Sign up, confirm the account, and set up the employer workspace.",
  },
  {
    title: "Choose a payroll plan",
    detail: "Subscribe to Starter at $49, Growth at $99, or Scale at $199 per month.",
  },
  {
    title: "Activate POS",
    detail:
      "Open POS, add the $100/month add-on, and accept the merchant terms. Cash sales can be recorded after that. Card payments still require Stripe setup.",
  },
] as const;

export const POS_FAQS = [
  {
    q: "How much does Blossom POS cost?",
    a: "Blossom POS is a $100/month or $1,000/year add-on. It is billed in addition to the company payroll plan. Annual billing saves 2 months.",
  },
  {
    q: "How does POS combine with payroll plans?",
    a: "Starter plus POS is $149/month or $1,490/year, Growth plus POS is $199/month or $1,990/year, and Scale plus POS is $299/month or $2,990/year.",
  },
  {
    q: "Can the register record cash sales?",
    a: "Yes. Cash sales can be recorded in Blossom POS before Stripe Connect is linked, and they update stock, receipts, and profit and loss.",
  },
  {
    q: "Do card payments work immediately?",
    a: "Card payments require Stripe setup. Each merchant must complete Stripe Connect onboarding before card sales can be charged. Cash, catalog, profit and loss, and restock can be used while that setup is unfinished.",
  },
  {
    q: "Who is the merchant of record?",
    a: "The business using Blossom POS is the merchant of record for every customer sale. Blossom Payroll provides the software only.",
  },
  {
    q: "Can restaurants use Bin Charts to control food waste?",
    a: "Yes. Bin Charts & Food Waste Control is optional. After a manager turns it on, Blossom POS builds hourly bin counts from completed sales, records prep and waste, and shows food cost, including logged waste, against profit.",
  },
  {
    q: "What POS hardware works with Blossom POS?",
    a: "Merchants with Stripe Connect enabled can pair internet-connected Stripe Terminal countertop readers (such as BBPOS WisePOS E or Stripe Reader S700) for tap and chip payments. Blossom POS also formats 80mm and 58mm thermal receipts, supports direct ESC/POS receipt printing and cash-drawer kick pulses over WebSerial/WebUSB in supported desktop browsers (with a browser print fallback), and works with standard USB keyboard-wedge barcode scanners for quick SKU entry.",
  },
] as const;

export function payrollPosTotal(monthlyPrice: number): number {
  return monthlyPrice + POS_ADDON_MONTHLY;
}

export function payrollPosAnnualTotal(annualPrice: number): number {
  return annualPrice + POS_ADDON_ANNUAL;
}

export function planPosTotals() {
  return PLANS.map((plan) => ({
    tier: plan.tier,
    name: plan.name,
    payroll: plan.monthlyPrice,
    pos: POS_ADDON_MONTHLY,
    total: payrollPosTotal(plan.monthlyPrice),
    payrollLabel: formatPlanPrice(plan.monthlyPrice),
    totalLabel: formatPlanPrice(payrollPosTotal(plan.monthlyPrice)),
    annualPayroll: plan.annualPrice,
    annualPos: POS_ADDON_ANNUAL,
    annualTotal: payrollPosAnnualTotal(plan.annualPrice),
    annualPayrollLabel: formatPlanPrice(plan.annualPrice),
    annualTotalLabel: formatPlanPrice(payrollPosAnnualTotal(plan.annualPrice)),
    employeeLimitLabel: planEmployeeLimitLabel(plan),
  }));
}

export function parseBillInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}
