import { buildSimplePdf } from "./pdf";
import type { Form940Worksheet, Form941Worksheet } from "./year-end";

export function w2Pdf(input: {
  year: number;
  employerName: string;
  ein: string;
  employeeName: string;
  employeeSsnMasked?: string;
  wages: number;
  federal: number;
  socialSecurityWages?: number;
  socialSecurity: number;
  medicareWages?: number;
  medicare: number;
  reportedTips?: number;
  state: number;
  stateCode: string;
}): Buffer {
  const ssWages = input.socialSecurityWages ?? input.wages;
  const medWages = input.medicareWages ?? input.wages;
  const lines = [
    "Copy B — To Be Filed With Employee's FEDERAL Tax Return",
    `Employer: ${input.employerName}    EIN: ${input.ein || "—"}`,
    `Employee: ${input.employeeName}${input.employeeSsnMasked ? `    SSN: ${input.employeeSsnMasked}` : ""}`,
    `Box 1 Wages, tips, other compensation: ${input.wages.toFixed(2)}`,
    `Box 2 Federal income tax withheld: ${input.federal.toFixed(2)}`,
    `Box 3 Social security wages: ${ssWages.toFixed(2)}`,
    `Box 4 Social security tax withheld: ${input.socialSecurity.toFixed(2)}`,
    `Box 5 Medicare wages and tips: ${medWages.toFixed(2)}`,
    `Box 6 Medicare tax withheld: ${input.medicare.toFixed(2)}`,
  ];
  if (typeof input.reportedTips === "number" && input.reportedTips > 0) {
    lines.push(`Box 7 Social security tips: ${input.reportedTips.toFixed(2)}`);
  }
  lines.push(
    `Box 15 State: ${input.stateCode || "—"}`,
    `Box 17 State income tax: ${input.state.toFixed(2)}`,
    "This print-ready worksheet is generated from Blossom Payroll year-to-date totals.",
    "Employers remain responsible for official SSA/IRS filing unless Check filing is active.",
  );
  return buildSimplePdf({
    title: `Form W-2 Wage and Tax Statement ${input.year}`,
    lines,
  });
}

export function nec1099Pdf(input: {
  year: number;
  payerName: string;
  ein: string;
  recipient: string;
  recipientTinMasked?: string;
  amount: number;
}): Buffer {
  return buildSimplePdf({
    title: `Form 1099-NEC Nonemployee Compensation ${input.year}`,
    lines: [
      "Copy B — For Recipient",
      `Payer: ${input.payerName}    EIN: ${input.ein || "—"}`,
      `Recipient: ${input.recipient}${input.recipientTinMasked ? `    TIN/SSN: ${input.recipientTinMasked}` : ""}`,
      `Box 1 Nonemployee compensation: ${input.amount.toFixed(2)}`,
      "Box 4 Federal income tax withheld: 0.00",
      "Print-ready copy for the contractor and the payer's records.",
    ],
  });
}

export function form941Pdf(sheet: Form941Worksheet, employer: string): Buffer {
  return buildSimplePdf({
    title: `Form 941 Employer's Quarterly Federal Tax Return ${sheet.year} Q${sheet.quarter}`,
    lines: [
      `Employer: ${employer}`,
      `Period: ${sheet.periodStart} to ${sheet.periodEnd}`,
      `Line 1 Number of employees: ${sheet.employeeCount}`,
      `Line 2 Wages, tips, and other compensation: ${sheet.wagesTipsOtherComp.toFixed(2)}`,
      `Line 3 Federal income tax withheld: ${sheet.federalIncomeTaxWithheld.toFixed(2)}`,
      `Line 5a Taxable social security wages: ${sheet.taxableSocialSecurityWages.toFixed(2)}`,
      `Line 5c Taxable Medicare wages: ${sheet.taxableMedicareWages.toFixed(2)}`,
      `Line 5d Additional Medicare wages: ${sheet.additionalMedicareWages.toFixed(2)}`,
      `Total taxes: ${sheet.totalTaxLiability.toFixed(2)}`,
      sheet.disclaimer,
    ],
  });
}

export function form940Pdf(sheet: Form940Worksheet, employer: string): Buffer {
  return buildSimplePdf({
    title: `Form 940 Employer's Annual Federal Unemployment Tax Return ${sheet.year}`,
    lines: [
      `Employer: ${employer}`,
      `Employees: ${sheet.employeeCount}`,
      `Total payments: ${sheet.totalPayments.toFixed(2)}`,
      `FUTA taxable wages: ${sheet.totalFutaTaxableWages.toFixed(2)}`,
      `FUTA tax: ${sheet.netFutaTax.toFixed(2)}`,
      sheet.disclaimer,
    ],
  });
}
