// Audit-Ready Payroll Reports:
// - Payroll Register (PDF + formula-safe CSV)
// - Cash Requirement & Employer Tax Liability Report
// - Department / Location Labor Cost Breakdown
// - Workers' Comp Pay-As-You-Go Wage Report by NCCI class code (excluding OT premium)
// - Multi-State PRWORA New Hire Reporting CSV
import { csvCell } from "./csv";
import { roundMoney } from "./labor";
import { buildSimplePdf } from "./pdf";

export type PayrollRegisterRow = {
  employeeId: number;
  employeeName: string;
  department: string;
  costCenterCode?: string;
  location?: string;
  locationCode?: string;
  cashTips?: number;
  chargedTips?: number;
  tipMakeupPay?: number;
  workerType: string;
  regularHours: number;
  overtimeHours: number;
  hourlyRate: number;
  grossPay: number;
  federalTax: number;
  stateTax: number;
  localTax?: number;
  socialSecurity: number;
  medicare: number;
  benefitsDeductions?: number;
  netPay: number;
  workersCompClassCode?: string;
};

export function buildPayrollRegisterCsv(rows: PayrollRegisterRow[]): string {
  const header = [
    "Employee ID",
    "Employee Name",
    "Department",
    "Location",
    "Worker Type",
    "Regular Hours",
    "Overtime Hours",
    "Gross Pay",
    "Federal Tax",
    "State Tax",
    "Local Tax",
    "Social Security",
    "Medicare",
    "Benefits",
    "Net Pay",
  ];
  const lines = [
    header.map((h) => csvCell(h)).join(","),
    ...rows.map((r) =>
      [
        r.employeeId,
        r.employeeName,
        r.department,
        r.location ?? r.department,
        r.workerType,
        r.regularHours.toFixed(2),
        r.overtimeHours.toFixed(2),
        roundMoney(r.grossPay).toFixed(2),
        roundMoney(r.federalTax).toFixed(2),
        roundMoney(r.stateTax).toFixed(2),
        roundMoney(r.localTax ?? 0).toFixed(2),
        roundMoney(r.socialSecurity).toFixed(2),
        roundMoney(r.medicare).toFixed(2),
        roundMoney(r.benefitsDeductions ?? 0).toFixed(2),
        roundMoney(r.netPay).toFixed(2),
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return lines.join("\n") + "\n";
}

export function buildPayrollRegisterPdf(input: {
  companyName: string;
  periodStart: string;
  periodEnd: string;
  rows: PayrollRegisterRow[];
}): Buffer {
  const totalGross = roundMoney(input.rows.reduce((s, r) => s + r.grossPay, 0));
  const totalNet = roundMoney(input.rows.reduce((s, r) => s + r.netPay, 0));
  const lines = [
    `Company: ${input.companyName}`,
    `Pay Period: ${input.periodStart} to ${input.periodEnd}`,
    `Employees: ${input.rows.length} | Total Gross: $${totalGross.toFixed(2)} | Total Net: $${totalNet.toFixed(2)}`,
    "--------------------------------------------------------------------------------",
    ...input.rows.map(
      (r) =>
        `${r.employeeName} (${r.department}) | Gross $${r.grossPay.toFixed(2)} | Fed $${r.federalTax.toFixed(2)} | State $${r.stateTax.toFixed(2)} | Net $${r.netPay.toFixed(2)}`,
    ),
  ];
  return buildSimplePdf({
    title: `Payroll Register (${input.periodStart} to ${input.periodEnd})`,
    lines,
  });
}

export type CashRequirementReport = {
  employeeNetPay: number;
  employeeWithholdings: number;
  employerSocialSecurity: number;
  employerMedicare: number;
  employerFuta: number;
  employerSuta: number;
  employerBenefits: number;
  totalTaxLiability: number;
  totalCashRequired: number;
};

export function buildCashRequirementReport(input: {
  rows: PayrollRegisterRow[];
  sutaRate?: number;
  futaRate?: number;
  employerBenefitsTotal?: number;
}): CashRequirementReport {
  const sutaRate = input.sutaRate ?? 0.027;
  const futaRate = input.futaRate ?? 0.006;

  let employeeNetPay = 0;
  let employeeWithholdings = 0;
  let employerSocialSecurity = 0;
  let employerMedicare = 0;
  let w2Gross = 0;

  for (const r of input.rows) {
    employeeNetPay += r.netPay;
    employeeWithholdings +=
      r.federalTax + r.stateTax + (r.localTax ?? 0) + r.socialSecurity + r.medicare;
    if (r.workerType.toLowerCase() !== "1099") {
      employerSocialSecurity += r.socialSecurity;
      employerMedicare += r.medicare;
      w2Gross += r.grossPay;
    }
  }

  const employerFuta = roundMoney(w2Gross * futaRate);
  const employerSuta = roundMoney(w2Gross * sutaRate);
  const employerBenefits = roundMoney(input.employerBenefitsTotal ?? 0);
  const totalTaxLiability = roundMoney(
    employeeWithholdings + employerSocialSecurity + employerMedicare + employerFuta + employerSuta,
  );
  const totalCashRequired = roundMoney(employeeNetPay + totalTaxLiability + employerBenefits);

  return {
    employeeNetPay: roundMoney(employeeNetPay),
    employeeWithholdings: roundMoney(employeeWithholdings),
    employerSocialSecurity: roundMoney(employerSocialSecurity),
    employerMedicare: roundMoney(employerMedicare),
    employerFuta,
    employerSuta,
    employerBenefits,
    totalTaxLiability,
    totalCashRequired,
  };
}

export type LaborCostBucket = {
  department: string;
  location: string;
  headcount: number;
  regularHours: number;
  overtimeHours: number;
  grossWages: number;
  employerTaxes: number;
  totalLaborCost: number;
};

export type ExtendedLaborCostBucket = LaborCostBucket & {
  costCenterCode: string;
  locationCode: string;
  cashTips: number;
  chargedTips: number;
  tipMakeupPay: number;
};

export function buildDepartmentLocationLaborReport(rows: PayrollRegisterRow[]): ExtendedLaborCostBucket[] {
  const map = new Map<string, ExtendedLaborCostBucket>();
  for (const r of rows) {
    const dept = r.department || "General";
    const loc = r.location || "Primary Location";
    const costCenterCode = r.costCenterCode || "";
    const locationCode = r.locationCode || "";
    const key = `${dept}::${loc}`;
    const bucket = map.get(key) ?? {
      department: dept,
      costCenterCode,
      location: loc,
      locationCode,
      headcount: 0,
      regularHours: 0,
      overtimeHours: 0,
      cashTips: 0,
      chargedTips: 0,
      tipMakeupPay: 0,
      grossWages: 0,
      employerTaxes: 0,
      totalLaborCost: 0,
    };
    const erTax = r.workerType.toLowerCase() === "1099" ? 0 : r.socialSecurity + r.medicare;
    bucket.headcount += 1;
    bucket.regularHours = roundMoney(bucket.regularHours + r.regularHours);
    bucket.overtimeHours = roundMoney(bucket.overtimeHours + r.overtimeHours);
    bucket.cashTips = roundMoney(bucket.cashTips + (r.cashTips ?? 0));
    bucket.chargedTips = roundMoney(bucket.chargedTips + (r.chargedTips ?? 0));
    bucket.tipMakeupPay = roundMoney(bucket.tipMakeupPay + (r.tipMakeupPay ?? 0));
    bucket.grossWages = roundMoney(bucket.grossWages + r.grossPay);
    bucket.employerTaxes = roundMoney(bucket.employerTaxes + erTax);
    bucket.totalLaborCost = roundMoney(bucket.grossWages + bucket.employerTaxes);
    map.set(key, bucket);
  }
  return Array.from(map.values()).sort((a, b) => a.location.localeCompare(b.location) || a.department.localeCompare(b.department));
}

export function buildLaborCostBreakdown(rows: PayrollRegisterRow[]) {
  const byLocationAndDepartment = buildDepartmentLocationLaborReport(rows);
  const locMap = new Map<string, { location: string; locationCode: string; headcount: number; grossWages: number; employerTaxes: number; cashTips: number; chargedTips: number; tipMakeupPay: number; totalLaborCost: number }>();
  const deptMap = new Map<string, { department: string; costCenterCode: string; headcount: number; grossWages: number; employerTaxes: number; cashTips: number; chargedTips: number; tipMakeupPay: number; totalLaborCost: number }>();
  for (const b of byLocationAndDepartment) {
    const l = locMap.get(b.location) ?? { location: b.location, locationCode: b.locationCode, headcount: 0, grossWages: 0, employerTaxes: 0, cashTips: 0, chargedTips: 0, tipMakeupPay: 0, totalLaborCost: 0 };
    l.headcount += b.headcount;
    l.grossWages = roundMoney(l.grossWages + b.grossWages);
    l.employerTaxes = roundMoney(l.employerTaxes + b.employerTaxes);
    l.cashTips = roundMoney(l.cashTips + b.cashTips);
    l.chargedTips = roundMoney(l.chargedTips + b.chargedTips);
    l.tipMakeupPay = roundMoney(l.tipMakeupPay + b.tipMakeupPay);
    l.totalLaborCost = roundMoney(l.totalLaborCost + b.totalLaborCost);
    locMap.set(b.location, l);

    const d = deptMap.get(b.department) ?? { department: b.department, costCenterCode: b.costCenterCode, headcount: 0, grossWages: 0, employerTaxes: 0, cashTips: 0, chargedTips: 0, tipMakeupPay: 0, totalLaborCost: 0 };
    d.headcount += b.headcount;
    d.grossWages = roundMoney(d.grossWages + b.grossWages);
    d.employerTaxes = roundMoney(d.employerTaxes + b.employerTaxes);
    d.cashTips = roundMoney(d.cashTips + b.cashTips);
    d.chargedTips = roundMoney(d.chargedTips + b.chargedTips);
    d.tipMakeupPay = roundMoney(d.tipMakeupPay + b.tipMakeupPay);
    d.totalLaborCost = roundMoney(d.totalLaborCost + b.totalLaborCost);
    deptMap.set(b.department, d);
  }
  const byLocation = Array.from(locMap.values()).sort((a, b) => a.location.localeCompare(b.location));
  const byDepartment = Array.from(deptMap.values()).sort((a, b) => a.department.localeCompare(b.department));
  const totals = {
    headcount: byLocationAndDepartment.reduce((s, b) => s + b.headcount, 0),
    grossWages: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.grossWages, 0)),
    employerTaxes: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.employerTaxes, 0)),
    cashTips: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.cashTips, 0)),
    chargedTips: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.chargedTips, 0)),
    tipMakeupPay: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.tipMakeupPay, 0)),
    totalLaborCost: roundMoney(byLocationAndDepartment.reduce((s, b) => s + b.totalLaborCost, 0)),
  };
  return { byLocationAndDepartment, byLocation, byDepartment, totals };
}

export function buildLaborCostCsv(rows: PayrollRegisterRow[]): string {
  const buckets = buildDepartmentLocationLaborReport(rows);
  const header = [
    "Location",
    "Location Code",
    "Department",
    "Cost Center",
    "Headcount",
    "Regular Hours",
    "Overtime Hours",
    "Cash Tips",
    "Charged Tips",
    "Tip Makeup Pay",
    "Gross Wages",
    "Employer Taxes",
    "Total Labor Cost",
  ];
  const lines = [
    header.map((h) => csvCell(h)).join(","),
    ...buckets.map((b) =>
      [
        b.location,
        b.locationCode,
        b.department,
        b.costCenterCode,
        b.headcount,
        b.regularHours.toFixed(2),
        b.overtimeHours.toFixed(2),
        b.cashTips.toFixed(2),
        b.chargedTips.toFixed(2),
        b.tipMakeupPay.toFixed(2),
        b.grossWages.toFixed(2),
        b.employerTaxes.toFixed(2),
        b.totalLaborCost.toFixed(2),
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return lines.join("\n") + "\n";
}

export type WorkersCompRow = {
  classCode: string;
  employeeCount: number;
  grossWages: number;
  excludedOvertimePremium: number;
  subjectWages: number;
  estimatedPremium: number;
};

/**
 * Workers' Comp Pay-As-You-Go wage report by NCCI class code.
 * Standard NCCI rule: overtime hours are included at straight-time rate (excluding the 0.5x OT premium).
 */
export function buildWorkersCompReport(
  rows: PayrollRegisterRow[],
  classRatesPer100: Record<string, number> = {},
): { rows: WorkersCompRow[]; csv: string } {
  const map = new Map<string, WorkersCompRow>();
  for (const r of rows) {
    if (r.workerType.toLowerCase() === "1099") continue;
    const code = (r.workersCompClassCode || "8810").trim();
    const otPremium = roundMoney(Math.max(0, r.overtimeHours) * Math.max(0, r.hourlyRate) * 0.5);
    const subject = roundMoney(Math.max(0, r.grossPay - otPremium));
    const rate = classRatesPer100[code] ?? 0.5;
    const bucket = map.get(code) ?? {
      classCode: code,
      employeeCount: 0,
      grossWages: 0,
      excludedOvertimePremium: 0,
      subjectWages: 0,
      estimatedPremium: 0,
    };
    bucket.employeeCount += 1;
    bucket.grossWages = roundMoney(bucket.grossWages + r.grossPay);
    bucket.excludedOvertimePremium = roundMoney(bucket.excludedOvertimePremium + otPremium);
    bucket.subjectWages = roundMoney(bucket.subjectWages + subject);
    bucket.estimatedPremium = roundMoney((bucket.subjectWages / 100) * rate);
    map.set(code, bucket);
  }
  const summary = Array.from(map.values()).sort((a, b) => a.classCode.localeCompare(b.classCode));
  const header = [
    "NCCI Class Code",
    "Employees",
    "Gross Wages",
    "Excluded OT Premium",
    "Subject Wages",
    "Estimated Premium",
  ];
  const csv =
    [
      header.map((h) => csvCell(h)).join(","),
      ...summary.map((s) =>
        [
          s.classCode,
          s.employeeCount,
          s.grossWages.toFixed(2),
          s.excludedOvertimePremium.toFixed(2),
          s.subjectWages.toFixed(2),
          s.estimatedPremium.toFixed(2),
        ]
          .map((c) => csvCell(c))
          .join(","),
      ),
    ].join("\n") + "\n";
  return { rows: summary, csv };
}

export type PrworaNewHireRow = {
  employeeFirstName: string;
  employeeLastName: string;
  employeeSsn: string;
  employeeAddress: string;
  employeeCity: string;
  employeeState: string;
  employeeZip: string;
  hireDate: string;
  workState: string;
  employerFein: string;
  employerName: string;
  employerAddress: string;
  employerCity: string;
  employerState: string;
  employerZip: string;
};

/** Multi-State New Hire Reporting CSV compliant with federal PRWORA (42 U.S.C. 653a). */
export function buildPrworaNewHireCsv(rows: PrworaNewHireRow[]): string {
  const header = [
    "Employee First Name",
    "Employee Last Name",
    "Employee SSN",
    "Employee Address",
    "Employee City",
    "Employee State",
    "Employee ZIP",
    "Date of Hire",
    "Work State",
    "Employer FEIN",
    "Employer Name",
    "Employer Address",
    "Employer City",
    "Employer State",
    "Employer ZIP",
  ];
  const lines = [
    header.map((h) => csvCell(h)).join(","),
    ...rows.map((r) =>
      [
        r.employeeFirstName,
        r.employeeLastName,
        r.employeeSsn.replace(/\D/g, ""),
        r.employeeAddress,
        r.employeeCity,
        r.employeeState,
        r.employeeZip,
        r.hireDate,
        r.workState.toUpperCase(),
        r.employerFein.replace(/\D/g, ""),
        r.employerName,
        r.employerAddress,
        r.employerCity,
        r.employerState,
        r.employerZip,
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return lines.join("\n") + "\n";
}
