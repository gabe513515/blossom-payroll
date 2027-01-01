import { roundMoney } from "./labor";
import { resolveTaxYear, type SupportedTaxYear } from "./tax-year";

export type FilingKey = "single" | "married" | "head_of_household";
export type TaxBracket = { upTo: number; rate: number };

export type StateTaxRule = {
  code: string;
  noWageTax?: boolean;
  standardDeduction: Record<FilingKey, number>;
  brackets: Record<FilingKey, TaxBracket[]>;
};

function flat(rate: number): StateTaxRule["brackets"] {
  const row: TaxBracket[] = [{ upTo: Infinity, rate }];
  return { single: row, married: row, head_of_household: row };
}

function ded(single: number, married = single * 2, hoh = single): Record<FilingKey, number> {
  return { single, married, head_of_household: hoh };
}

function prog(rows: Array<[number, number]>): TaxBracket[] {
  return rows.map(([upTo, rate]) => ({ upTo, rate }));
}

const NONE = { single: 0, married: 0, head_of_household: 0 };

/** 2026 withholding estimates: progressive brackets and standard deductions by state (preserved unchanged for 2026 runs). */
export const STATE_TAX_RULES_2026: Record<string, StateTaxRule> = {
  AL: { code: "AL", standardDeduction: ded(3000, 8500, 5200), brackets: { single: prog([[500, 0.02], [3000, 0.04], [Infinity, 0.05]]), married: prog([[1000, 0.02], [6000, 0.04], [Infinity, 0.05]]), head_of_household: prog([[500, 0.02], [3000, 0.04], [Infinity, 0.05]]) } },
  AK: { code: "AK", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  AZ: { code: "AZ", standardDeduction: ded(14600, 29200, 21900), brackets: flat(0.025) },
  AR: { code: "AR", standardDeduction: ded(2340, 4680, 2340), brackets: { single: prog([[4500, 0.02], [Infinity, 0.039]]), married: prog([[4500, 0.02], [Infinity, 0.039]]), head_of_household: prog([[4500, 0.02], [Infinity, 0.039]]) } },
  CA: { code: "CA", standardDeduction: ded(5540, 11080, 11080), brackets: { single: prog([[10756, 0.01], [25499, 0.02], [40245, 0.04], [55866, 0.06], [70606, 0.08], [360659, 0.093], [432787, 0.103], [721314, 0.113], [Infinity, 0.123]]), married: prog([[21512, 0.01], [50998, 0.02], [80490, 0.04], [111732, 0.06], [141212, 0.08], [721318, 0.093], [865574, 0.103], [1000000, 0.113], [Infinity, 0.123]]), head_of_household: prog([[21527, 0.01], [51000, 0.02], [65744, 0.04], [81364, 0.06], [96107, 0.08], [490493, 0.093], [588593, 0.103], [980987, 0.113], [Infinity, 0.123]]) } },
  CO: { code: "CO", standardDeduction: ded(15000, 30000, 22500), brackets: flat(0.044) },
  CT: { code: "CT", standardDeduction: NONE, brackets: { single: prog([[10000, 0.02], [50000, 0.045], [100000, 0.055], [200000, 0.06], [250000, 0.065], [500000, 0.069], [Infinity, 0.0699]]), married: prog([[20000, 0.02], [100000, 0.045], [200000, 0.055], [400000, 0.06], [500000, 0.065], [1000000, 0.069], [Infinity, 0.0699]]), head_of_household: prog([[16000, 0.02], [80000, 0.045], [160000, 0.055], [320000, 0.06], [400000, 0.065], [800000, 0.069], [Infinity, 0.0699]]) } },
  DE: { code: "DE", standardDeduction: ded(3250, 6500, 3250), brackets: { single: prog([[2000, 0], [5000, 0.022], [10000, 0.039], [20000, 0.048], [25000, 0.052], [60000, 0.0555], [Infinity, 0.066]]), married: prog([[2000, 0], [5000, 0.022], [10000, 0.039], [20000, 0.048], [25000, 0.052], [60000, 0.0555], [Infinity, 0.066]]), head_of_household: prog([[2000, 0], [5000, 0.022], [10000, 0.039], [20000, 0.048], [25000, 0.052], [60000, 0.0555], [Infinity, 0.066]]) } },
  DC: { code: "DC", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[10000, 0.04], [40000, 0.06], [60000, 0.065], [250000, 0.085], [500000, 0.0925], [1000000, 0.0975], [Infinity, 0.1075]]), married: prog([[10000, 0.04], [40000, 0.06], [60000, 0.065], [250000, 0.085], [500000, 0.0925], [1000000, 0.0975], [Infinity, 0.1075]]), head_of_household: prog([[10000, 0.04], [40000, 0.06], [60000, 0.065], [250000, 0.085], [500000, 0.0925], [1000000, 0.0975], [Infinity, 0.1075]]) } },
  FL: { code: "FL", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  GA: { code: "GA", standardDeduction: ded(12000, 24000, 12000), brackets: flat(0.0519) },
  HI: { code: "HI", standardDeduction: ded(2200, 4400, 3212), brackets: { single: prog([[9600, 0.014], [14400, 0.032], [19200, 0.055], [24000, 0.064], [36000, 0.068], [48000, 0.072], [125000, 0.076], [175000, 0.079], [225000, 0.0825], [275000, 0.09], [325000, 0.1], [Infinity, 0.11]]), married: prog([[19200, 0.014], [28800, 0.032], [38400, 0.055], [48000, 0.064], [72000, 0.068], [96000, 0.072], [250000, 0.076], [350000, 0.079], [450000, 0.0825], [550000, 0.09], [650000, 0.1], [Infinity, 0.11]]), head_of_household: prog([[14400, 0.014], [21600, 0.032], [28800, 0.055], [36000, 0.064], [54000, 0.068], [72000, 0.072], [187500, 0.076], [262500, 0.079], [337500, 0.0825], [412500, 0.09], [487500, 0.1], [Infinity, 0.11]]) } },
  ID: { code: "ID", standardDeduction: ded(15000, 30000, 22500), brackets: flat(0.05695) },
  IL: { code: "IL", standardDeduction: NONE, brackets: flat(0.0495) },
  IN: { code: "IN", standardDeduction: NONE, brackets: flat(0.03) },
  IA: { code: "IA", standardDeduction: NONE, brackets: flat(0.038) },
  KS: { code: "KS", standardDeduction: ded(3500, 8000, 6000), brackets: { single: prog([[23000, 0.052], [Infinity, 0.0558]]), married: prog([[46000, 0.052], [Infinity, 0.0558]]), head_of_household: prog([[23000, 0.052], [Infinity, 0.0558]]) } },
  KY: { code: "KY", standardDeduction: ded(3270), brackets: flat(0.035) },
  LA: { code: "LA", standardDeduction: NONE, brackets: flat(0.03) },
  ME: { code: "ME", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[26800, 0.058], [63450, 0.0675], [Infinity, 0.0715]]), married: prog([[53600, 0.058], [126900, 0.0675], [Infinity, 0.0715]]), head_of_household: prog([[40200, 0.058], [95150, 0.0675], [Infinity, 0.0715]]) } },
  MD: { code: "MD", standardDeduction: ded(2550, 5150, 2550), brackets: { single: prog([[1000, 0.02], [2000, 0.03], [3000, 0.04], [100000, 0.0475], [125000, 0.05], [150000, 0.0525], [250000, 0.055], [Infinity, 0.0575]]), married: prog([[1000, 0.02], [2000, 0.03], [3000, 0.04], [150000, 0.0475], [175000, 0.05], [225000, 0.0525], [300000, 0.055], [Infinity, 0.0575]]), head_of_household: prog([[1000, 0.02], [2000, 0.03], [3000, 0.04], [100000, 0.0475], [125000, 0.05], [150000, 0.0525], [250000, 0.055], [Infinity, 0.0575]]) } },
  MA: { code: "MA", standardDeduction: NONE, brackets: { single: prog([[1083150, 0.05], [Infinity, 0.09]]), married: prog([[1083150, 0.05], [Infinity, 0.09]]), head_of_household: prog([[1083150, 0.05], [Infinity, 0.09]]) } },
  MI: { code: "MI", standardDeduction: NONE, brackets: flat(0.0425) },
  MN: { code: "MN", standardDeduction: ded(14950, 29900, 22500), brackets: { single: prog([[32570, 0.0535], [106990, 0.068], [198630, 0.0785], [Infinity, 0.0985]]), married: prog([[47620, 0.0535], [189180, 0.068], [330410, 0.0785], [Infinity, 0.0985]]), head_of_household: prog([[40100, 0.0535], [161130, 0.068], [264050, 0.0785], [Infinity, 0.0985]]) } },
  MS: { code: "MS", standardDeduction: ded(2300, 4600, 3400), brackets: { single: prog([[10000, 0], [Infinity, 0.044]]), married: prog([[10000, 0], [Infinity, 0.044]]), head_of_household: prog([[10000, 0], [Infinity, 0.044]]) } },
  MO: { code: "MO", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[1313, 0], [2626, 0.02], [3939, 0.025], [5252, 0.03], [6565, 0.035], [7878, 0.04], [9191, 0.045], [Infinity, 0.047]]), married: prog([[1313, 0], [2626, 0.02], [3939, 0.025], [5252, 0.03], [6565, 0.035], [7878, 0.04], [9191, 0.045], [Infinity, 0.047]]), head_of_household: prog([[1313, 0], [2626, 0.02], [3939, 0.025], [5252, 0.03], [6565, 0.035], [7878, 0.04], [9191, 0.045], [Infinity, 0.047]]) } },
  MT: { code: "MT", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[21100, 0.047], [Infinity, 0.059]]), married: prog([[42200, 0.047], [Infinity, 0.059]]), head_of_household: prog([[31700, 0.047], [Infinity, 0.059]]) } },
  NE: { code: "NE", standardDeduction: ded(8600, 17200, 12600), brackets: { single: prog([[4030, 0.0246], [24120, 0.0351], [38870, 0.0501], [Infinity, 0.052]]), married: prog([[8040, 0.0246], [48250, 0.0351], [77730, 0.0501], [Infinity, 0.052]]), head_of_household: prog([[7510, 0.0246], [38590, 0.0351], [57630, 0.0501], [Infinity, 0.052]]) } },
  NV: { code: "NV", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  NH: { code: "NH", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  NJ: { code: "NJ", standardDeduction: NONE, brackets: { single: prog([[20000, 0.014], [35000, 0.0175], [40000, 0.035], [75000, 0.05525], [500000, 0.0637], [1000000, 0.0897], [Infinity, 0.1075]]), married: prog([[20000, 0.014], [50000, 0.0175], [70000, 0.0245], [80000, 0.035], [150000, 0.05525], [500000, 0.0637], [1000000, 0.0897], [Infinity, 0.1075]]), head_of_household: prog([[20000, 0.014], [50000, 0.0175], [70000, 0.0245], [80000, 0.035], [150000, 0.05525], [500000, 0.0637], [1000000, 0.0897], [Infinity, 0.1075]]) } },
  NM: { code: "NM", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[5500, 0.015], [16500, 0.032], [33500, 0.043], [66500, 0.047], [210000, 0.049], [Infinity, 0.059]]), married: prog([[8000, 0.015], [25000, 0.032], [50000, 0.043], [100000, 0.047], [315000, 0.049], [Infinity, 0.059]]), head_of_household: prog([[7000, 0.015], [21000, 0.032], [42000, 0.043], [83000, 0.047], [260000, 0.049], [Infinity, 0.059]]) } },
  NY: { code: "NY", standardDeduction: ded(8000, 16050, 11200), brackets: { single: prog([[8500, 0.04], [11700, 0.045], [13900, 0.0525], [80650, 0.055], [215400, 0.06], [1077550, 0.0685], [5000000, 0.0965], [25000000, 0.103], [Infinity, 0.109]]), married: prog([[17150, 0.04], [23600, 0.045], [27900, 0.0525], [161550, 0.055], [323200, 0.06], [2155350, 0.0685], [5000000, 0.0965], [25000000, 0.103], [Infinity, 0.109]]), head_of_household: prog([[12800, 0.04], [17650, 0.045], [20900, 0.0525], [107650, 0.055], [269300, 0.06], [1616450, 0.0685], [5000000, 0.0965], [25000000, 0.103], [Infinity, 0.109]]) } },
  NC: { code: "NC", standardDeduction: ded(12750, 25500, 19125), brackets: flat(0.0425) },
  ND: { code: "ND", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[48475, 0], [244825, 0.0195], [Infinity, 0.025]]), married: prog([[80975, 0], [298075, 0.0195], [Infinity, 0.025]]), head_of_household: prog([[64950, 0], [271450, 0.0195], [Infinity, 0.025]]) } },
  OH: { code: "OH", standardDeduction: NONE, brackets: { single: prog([[26050, 0], [100000, 0.0275], [Infinity, 0.035]]), married: prog([[26050, 0], [100000, 0.0275], [Infinity, 0.035]]), head_of_household: prog([[26050, 0], [100000, 0.0275], [Infinity, 0.035]]) } },
  OK: { code: "OK", standardDeduction: ded(6350, 12700, 9350), brackets: { single: prog([[1000, 0.0025], [2500, 0.0075], [3750, 0.0175], [4900, 0.0275], [7200, 0.0375], [Infinity, 0.0475]]), married: prog([[2000, 0.0025], [5000, 0.0075], [7500, 0.0175], [9800, 0.0275], [12200, 0.0375], [Infinity, 0.0475]]), head_of_household: prog([[1000, 0.0025], [2500, 0.0075], [3750, 0.0175], [4900, 0.0275], [7200, 0.0375], [Infinity, 0.0475]]) } },
  OR: { code: "OR", standardDeduction: ded(2800, 5600, 2800), brackets: { single: prog([[4400, 0.0475], [11050, 0.0675], [125000, 0.0875], [Infinity, 0.099]]), married: prog([[8800, 0.0475], [22100, 0.0675], [250000, 0.0875], [Infinity, 0.099]]), head_of_household: prog([[4400, 0.0475], [11050, 0.0675], [125000, 0.0875], [Infinity, 0.099]]) } },
  PA: { code: "PA", standardDeduction: NONE, brackets: flat(0.0307) },
  RI: { code: "RI", standardDeduction: ded(10900, 21800, 16350), brackets: { single: prog([[79900, 0.0375], [181650, 0.0475], [Infinity, 0.0599]]), married: prog([[79900, 0.0375], [181650, 0.0475], [Infinity, 0.0599]]), head_of_household: prog([[79900, 0.0375], [181650, 0.0475], [Infinity, 0.0599]]) } },
  SC: { code: "SC", standardDeduction: ded(15000, 30000, 22500), brackets: { single: prog([[3560, 0], [17830, 0.03], [Infinity, 0.062]]), married: prog([[3560, 0], [17830, 0.03], [Infinity, 0.062]]), head_of_household: prog([[3560, 0], [17830, 0.03], [Infinity, 0.062]]) } },
  SD: { code: "SD", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  TN: { code: "TN", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  TX: { code: "TX", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  UT: { code: "UT", standardDeduction: NONE, brackets: flat(0.0455) },
  VT: { code: "VT", standardDeduction: ded(7400, 14850, 11100), brackets: { single: prog([[47900, 0.0335], [116000, 0.066], [242000, 0.076], [Infinity, 0.0875]]), married: prog([[79950, 0.0335], [193300, 0.066], [294600, 0.076], [Infinity, 0.0875]]), head_of_household: prog([[64150, 0.0335], [165700, 0.066], [268300, 0.076], [Infinity, 0.0875]]) } },
  VA: { code: "VA", standardDeduction: ded(8500, 17000, 8500), brackets: { single: prog([[3000, 0.02], [5000, 0.03], [17000, 0.05], [Infinity, 0.0575]]), married: prog([[3000, 0.02], [5000, 0.03], [17000, 0.05], [Infinity, 0.0575]]), head_of_household: prog([[3000, 0.02], [5000, 0.03], [17000, 0.05], [Infinity, 0.0575]]) } },
  WA: { code: "WA", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
  WV: { code: "WV", standardDeduction: NONE, brackets: { single: prog([[10000, 0.0222], [25000, 0.0296], [40000, 0.0333], [60000, 0.0444], [Infinity, 0.0482]]), married: prog([[10000, 0.0222], [25000, 0.0296], [40000, 0.0333], [60000, 0.0444], [Infinity, 0.0482]]), head_of_household: prog([[10000, 0.0222], [25000, 0.0296], [40000, 0.0333], [60000, 0.0444], [Infinity, 0.0482]]) } },
  WI: { code: "WI", standardDeduction: ded(13690, 24670, 13690), brackets: { single: prog([[14680, 0.035], [29370, 0.044], [323290, 0.053], [Infinity, 0.0765]]), married: prog([[19580, 0.035], [39150, 0.044], [431060, 0.053], [Infinity, 0.0765]]), head_of_household: prog([[14680, 0.035], [29370, 0.044], [323290, 0.053], [Infinity, 0.0765]]) } },
  WY: { code: "WY", noWageTax: true, standardDeduction: NONE, brackets: flat(0) },
};

/**
 * 2027 state income tax withholding rules.
 * Official 2027 updates verified from state revenue departments:
 * - NC: 3.99% flat rate (down from 4.25% in 2026 table). Source: https://www.ncdor.gov/taxes-forms/individual-income-tax/tax-rate-schedules
 * - OH: 2.75% flat rate on taxable income over $26,050 (0% up to $26,050). Source: https://tax.ohio.gov/individual/who-must-file/whats-new
 * Other states carry forward 2026 tables where 2027 official tables are unchanged or pending verification.
 */
export const STATE_TAX_RULES_2027: Record<string, StateTaxRule> = {
  ...STATE_TAX_RULES_2026,
  // Source: https://www.ncdor.gov/taxes-forms/individual-income-tax/tax-rate-schedules
  NC: { code: "NC", standardDeduction: ded(12750, 25500, 19125), brackets: flat(0.0399) },
  // Source: https://tax.ohio.gov/individual/who-must-file/whats-new
  OH: {
    code: "OH",
    standardDeduction: NONE,
    brackets: {
      single: prog([[26050, 0], [Infinity, 0.0275]]),
      married: prog([[26050, 0], [Infinity, 0.0275]]),
      head_of_household: prog([[26050, 0], [Infinity, 0.0275]]),
    },
  },
};

export const STATE_TAX_RULES_BY_YEAR: Record<SupportedTaxYear, Record<string, StateTaxRule>> = {
  2026: STATE_TAX_RULES_2026,
  2027: STATE_TAX_RULES_2027,
};

/** Default (current tax year: 2027) state withholding rules. */
export const STATE_TAX_RULES: Record<string, StateTaxRule> = STATE_TAX_RULES_2027;

export function stateTaxRulesForYear(
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): Record<string, StateTaxRule> {
  return STATE_TAX_RULES_BY_YEAR[resolveTaxYear(taxYear)];
}

export function filingKey(status: string | undefined): FilingKey {
  if (status === "married" || status === "married_higher") return "married";
  if (status === "head_of_household") return "head_of_household";
  return "single";
}

export function taxFromBrackets(taxable: number, brackets: TaxBracket[]): number {
  let tax = 0;
  let previous = 0;
  for (const bracket of brackets) {
    const slice = Math.min(taxable, bracket.upTo) - previous;
    if (slice > 0) tax += slice * bracket.rate;
    if (taxable <= bracket.upTo) break;
    previous = bracket.upTo;
  }
  return tax;
}

export function calculateStateIncomeTax(input: {
  state: string;
  annualWages: number;
  filingStatus?: string;
  periods: number;
  taxYear?: number;
  payDate?: string;
}): number {
  const code = input.state.trim().toUpperCase();
  const year = resolveTaxYear({ taxYear: input.taxYear, payDate: input.payDate });
  const rule = STATE_TAX_RULES_BY_YEAR[year][code];
  if (!rule || rule.noWageTax) return 0;
  const filing = filingKey(input.filingStatus);
  const deduction = rule.standardDeduction[filing] ?? 0;
  const taxable = Math.max(0, input.annualWages - deduction);
  const annual = taxFromBrackets(taxable, rule.brackets[filing] ?? rule.brackets.single);
  return roundMoney(annual / Math.max(1, input.periods));
}

const NYC_BRACKETS: Record<FilingKey, TaxBracket[]> = {
  single: prog([[12000, 0.03078], [25000, 0.03762], [50000, 0.03819], [Infinity, 0.03876]]),
  married: prog([[21600, 0.03078], [45000, 0.03762], [90000, 0.03819], [Infinity, 0.03876]]),
  head_of_household: prog([[14400, 0.03078], [30000, 0.03762], [60000, 0.03819], [Infinity, 0.03876]]),
};

export function calculateLocalIncomeTax(input: {
  locality: string;
  annualWages: number;
  filingStatus?: string;
  periods: number;
  stateTaxAnnual?: number;
}): number {
  const locality = input.locality.trim().toLowerCase();
  if (!locality) return 0;
  const filing = filingKey(input.filingStatus);
  if (locality === "nyc" || locality === "new york city" || locality === "new york, ny") {
    const annual = taxFromBrackets(Math.max(0, input.annualWages), NYC_BRACKETS[filing]);
    return roundMoney(annual / Math.max(1, input.periods));
  }
  if (locality === "yonkers") {
    const resident = (input.stateTaxAnnual ?? 0) * 0.1675;
    return roundMoney(resident / Math.max(1, input.periods));
  }
  return 0;
}

export const ALL_STATE_CODES = Object.keys(STATE_TAX_RULES);
