import { roundMoney } from "./labor";

export type LocalJurisdictionCode =
  | "NY-NYC"
  | "NY-YONKERS"
  | "PA-PHL"
  | "PA-EIT"
  | "OH-MUNI"
  | "MD-COUNTY"
  | "IN-COUNTY"
  | "MI-DETROIT"
  | "KY-LOUISVILLE";

export type LocalTaxRule = {
  code: LocalJurisdictionCode;
  state: string;
  label: string;
  residentRate: number;
  nonResidentRate: number;
  /** Yonkers resident tax is a percentage surcharge on NY state withholding. */
  isStateSurcharge?: boolean;
};

export const LOCAL_TAX_RULES: Record<LocalJurisdictionCode, LocalTaxRule> = {
  "NY-NYC": {
    code: "NY-NYC",
    state: "NY",
    label: "New York City Resident Income Tax",
    residentRate: 0.03876,
    nonResidentRate: 0,
  },
  "NY-YONKERS": {
    code: "NY-YONKERS",
    state: "NY",
    label: "Yonkers Income Tax Surcharge",
    residentRate: 0.1675,
    nonResidentRate: 0.005,
    isStateSurcharge: true,
  },
  "PA-PHL": {
    code: "PA-PHL",
    state: "PA",
    label: "Philadelphia Wage Tax",
    residentRate: 0.0374,
    nonResidentRate: 0.0343,
  },
  "PA-EIT": {
    code: "PA-EIT",
    state: "PA",
    label: "Pennsylvania Local Earned Income Tax (EIT)",
    residentRate: 0.01,
    nonResidentRate: 0.01,
  },
  "OH-MUNI": {
    code: "OH-MUNI",
    state: "OH",
    label: "Ohio Municipal Income Tax",
    residentRate: 0.025,
    nonResidentRate: 0.025,
  },
  "MD-COUNTY": {
    code: "MD-COUNTY",
    state: "MD",
    label: "Maryland County Local Income Tax",
    residentRate: 0.032,
    nonResidentRate: 0.0225,
  },
  "IN-COUNTY": {
    code: "IN-COUNTY",
    state: "IN",
    label: "Indiana County Local Income Tax",
    residentRate: 0.0202,
    nonResidentRate: 0.0202,
  },
  "MI-DETROIT": {
    code: "MI-DETROIT",
    state: "MI",
    label: "City of Detroit Income Tax",
    residentRate: 0.024,
    nonResidentRate: 0.012,
  },
  "KY-LOUISVILLE": {
    code: "KY-LOUISVILLE",
    state: "KY",
    label: "Louisville / Jefferson County Occupational Tax",
    residentRate: 0.022,
    nonResidentRate: 0.0145,
  },
};

export type LocalWithholdingInput = {
  jurisdiction: LocalJurisdictionCode;
  taxableWages: number;
  resident: boolean;
  /** Optional custom municipal/county rate override (e.g., 0.02 for 2.0%). */
  customRate?: number;
  /** Required for NY-YONKERS resident surcharge calculation. */
  stateWithholding?: number;
};

export type LocalWithholdingResult = {
  jurisdiction: LocalJurisdictionCode;
  label: string;
  resident: boolean;
  effectiveRate: number;
  taxAmount: number;
};

export function calculateLocalWithholding(input: LocalWithholdingInput): LocalWithholdingResult {
  const rule = LOCAL_TAX_RULES[input.jurisdiction];
  const wages = Math.max(0, input.taxableWages);
  const rate =
    typeof input.customRate === "number" && Number.isFinite(input.customRate) && input.customRate >= 0
      ? input.customRate
      : input.resident
        ? rule.residentRate
        : rule.nonResidentRate;

  let taxAmount: number;
  if (rule.isStateSurcharge && input.resident) {
    taxAmount = roundMoney(Math.max(0, input.stateWithholding ?? 0) * rate);
  } else {
    taxAmount = roundMoney(wages * rate);
  }

  return {
    jurisdiction: rule.code,
    label: rule.label,
    resident: input.resident,
    effectiveRate: rate,
    taxAmount,
  };
}

/**
 * Interstate income-tax reciprocity agreements:
 * Key = work state, Value = set of resident states with reciprocity (withhold resident state tax instead).
 */
const RECIPROCITY_MAP: Record<string, Record<string, string>> = {
  PA: { NJ: "REV-419", MD: "REV-419", VA: "REV-419", OH: "REV-419", IN: "REV-419", WV: "REV-419" },
  NJ: { PA: "NJ-165" },
  VA: { MD: "VA-4", DC: "VA-4", PA: "VA-4", WV: "VA-4", KY: "VA-4" },
  MD: { VA: "MW507", DC: "MW507", PA: "MW507", WV: "MW507" },
  DC: { VA: "D-4A", MD: "D-4A" },
  IL: { WI: "IL-W-5-NR", IA: "IL-W-5-NR", KY: "IL-W-5-NR", MI: "IL-W-5-NR" },
  WI: { IL: "W-220", IA: "W-220", KY: "W-220", MI: "W-220", IN: "W-220" },
  IA: { IL: "44-016" },
  KY: { IL: "42A809", WI: "42A809", MI: "42A809", VA: "42A809", OH: "42A809", IN: "42A809", WV: "42A809" },
  MI: { IL: "MI-W4", WI: "MI-W4", KY: "MI-W4", OH: "MI-W4", IN: "MI-W4", MN: "MI-W4" },
};

export type ReciprocityResolution = {
  workState: string;
  residentState: string;
  reciprocal: boolean;
  withholdingState: string;
  exemptionCertificate: string | null;
  rule: string;
};

export function resolveInterstateReciprocity(workState: string, residentState: string): ReciprocityResolution {
  const work = workState.trim().toUpperCase();
  const resident = residentState.trim().toUpperCase();

  if (!work || !resident || work === resident) {
    return {
      workState: work,
      residentState: resident || work,
      reciprocal: false,
      withholdingState: work || resident,
      exemptionCertificate: null,
      rule: "Same-state employment; withhold work state income tax.",
    };
  }

  const cert = RECIPROCITY_MAP[work]?.[resident] ?? null;
  if (cert) {
    return {
      workState: work,
      residentState: resident,
      reciprocal: true,
      withholdingState: resident,
      exemptionCertificate: cert,
      rule: `Reciprocity applies between ${work} (work) and ${resident} (resident): withhold ${resident} tax with certificate ${cert}.`,
    };
  }

  return {
    workState: work,
    residentState: resident,
    reciprocal: false,
    withholdingState: work,
    exemptionCertificate: null,
    rule: `No reciprocity between ${work} and ${resident}; withhold ${work} work-state tax.`,
  };
}
