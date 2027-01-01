export const SUPPORTED_TAX_YEARS = [2026, 2027] as const;
export type SupportedTaxYear = (typeof SUPPORTED_TAX_YEARS)[number];
export const DEFAULT_TAX_YEAR: SupportedTaxYear = 2027;
export const TAX_YEAR: SupportedTaxYear = DEFAULT_TAX_YEAR;

/**
 * Resolves the applicable payroll tax year from a pay date (check date) or explicit tax year.
 * Under IRS constructive receipt rules (Pub. 15), wages are taxed using the tables for the
 * calendar year in which the employee is paid (the check/pay date), not the pay period end date.
 */
export function resolveTaxYear(
  input?: { taxYear?: number | null; payDate?: string | null } | number | string | null,
): SupportedTaxYear {
  if (typeof input === "number") {
    return clampTaxYear(input);
  }
  if (typeof input === "string") {
    const parsed = parseYearFromDate(input);
    return parsed != null ? clampTaxYear(parsed) : DEFAULT_TAX_YEAR;
  }
  if (input && typeof input === "object") {
    if (input.payDate) {
      const parsed = parseYearFromDate(input.payDate);
      if (parsed != null) return clampTaxYear(parsed);
    }
    if (input.taxYear != null && Number.isFinite(input.taxYear)) {
      return clampTaxYear(input.taxYear);
    }
  }
  return DEFAULT_TAX_YEAR;
}

function parseYearFromDate(dateStr: string): number | null {
  const match = /^(\d{4})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

function clampTaxYear(year: number): SupportedTaxYear {
  if (year <= 2026) return 2026;
  return 2027;
}

/** Official government sources for 2027 tax figures (and explicit pending items). */
export const TAX_YEAR_2027_SOURCES = {
  federalInflationAdjustments:
    "https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2027-taxpayers-continue-to-benefit-from-the-working-families-tax-cuts",
  pub15t2027: "https://www.irs.gov/publications/p15t",
  pub15_2027: "https://www.irs.gov/publications/p15",
  ssaWageBase2027: "https://www.ssa.gov/news/en/cola/factsheets/2027.html",
  retirement401k2027:
    "https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500",
  hsa2027RevProc2026_24: "https://www.irs.gov/irb/2026-25_IRB",
  futaCreditReduction:
    "https://www.irs.gov/businesses/small-businesses-self-employed/futa-credit-reduction",
  states: {
    CO_SUTA: "https://cdle.colorado.gov/ui/employers/requirements/premiums/premium-rates",
    CT_SUTA:
      "https://portal.ct.gov/dol/divisions/unemployment-insurance-tax/important-information-regarding-unemployment-insurance-tax-and-benefits-for-2027",
    MA_PFML:
      "https://www.mass.gov/info-details/paid-family-and-medical-leave-employer-contribution-rates-and-calculator",
    NC_INCOME_TAX: "https://www.ncdor.gov/taxes-forms/individual-income-tax/tax-rate-schedules",
    NJ_UI_TDI_FLI:
      "https://www.nj.gov/labor/lwdhome/press/2026/20261221_benefit_rates.shtml",
    NY_PFL:
      "https://www.dfs.ny.gov/apps-and-licensing/health-insurers/pfl-rate-decision-2027-page",
    NY_SUTA: "https://dol.ny.gov/bizserve/ui/prg/rate/wbarchive",
    OH_INCOME_TAX: "https://tax.ohio.gov/individual/who-must-file/whats-new",
    OR_SUTA_PFML: "https://www.oregon.gov/employ/businesses/pages/current-tax-rate.aspx",
    TX_SUTA: "https://www.twc.texas.gov/programs/unemployment-tax/tax-rates",
    WA_PFML: "https://paidleave.wa.gov/updates/",
  },
  pendingOfficial2027: [
    "FUTA 2027 credit-reduction states (DOL announces final states after Nov 10, 2027)",
    "CA 2027 SDI rate (edd.ca.gov returned 403 to automated fetch; keeping 2026 1.2% until verified)",
    "CO 2027 income tax brackets & FAMLI rate (official 2027 rate table pending verification)",
    "WA 2027 SUTA taxable wage base (esd.wa.gov returned 403 to automated fetch; keeping 2026 $72,800 until verified)",
    "Remaining indexed state SUTA wage bases and 2027 state income tax withholding tables (GA, HI, ID, IN, IA, KS, KY, LA, ME, MN, MS, MT, NE, NM, ND, OK, RI, UT, VT, WY)",
  ],
} as const;
