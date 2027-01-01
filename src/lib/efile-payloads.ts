// E-File-Ready Tax Payloads:
// 1) W-2 SSA EFW2 fixed-width (512-byte records: RA, RE, RW, RS, RT, RF)
// 2) 1099-NEC IRS IRIS CSV & JSON bulk-upload payload
// 3) Form 941 & Form 940 structured e-file JSON payloads
import { csvCell } from "./csv";
import { roundMoney } from "./labor";

export const EFW2_RECORD_LENGTH = 512;

function efwAlpha(value: string, length: number): string {
  return value.replace(/[^A-Za-z0-9 .,'/#-]/g, " ").toUpperCase().slice(0, length).padEnd(length, " ");
}

function efwNum(value: number | string, length: number): string {
  const digits = String(value).replace(/\D/g, "");
  return digits.slice(-length).padStart(length, "0");
}

function efwCents(dollars: number, length = 11): string {
  const c = Math.max(0, Math.round((Number.isFinite(dollars) ? dollars : 0) * 100));
  return String(c).slice(-length).padStart(length, "0");
}

function assertEfw2Line(line: string): string {
  if (line.length > EFW2_RECORD_LENGTH) {
    throw new Error(`EFW2 record length overflow: ${line.length} > ${EFW2_RECORD_LENGTH}`);
  }
  return line.padEnd(EFW2_RECORD_LENGTH, " ");
}

export type Efw2Employer = {
  taxYear: number;
  ein: string;
  companyName: string;
  streetAddress: string;
  city: string;
  state: string;
  zip: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
};

export type Efw2Employee = {
  ssn: string;
  firstName: string;
  lastName: string;
  streetAddress: string;
  city: string;
  state: string;
  zip: string;
  wages: number;
  federalTaxWithheld: number;
  socialSecurityWages: number;
  socialSecurityTax: number;
  medicareWages: number;
  medicareTax: number;
  stateWages?: number;
  stateTaxWithheld?: number;
  box12D?: number;
  box12AA?: number;
  box12W?: number;
  box12DD?: number;
};

export function buildW2Efw2File(employer: Efw2Employer, employees: Efw2Employee[]): {
  content: string;
  recordCount: number;
  employeeCount: number;
  totalWages: number;
} {
  const lines: string[] = [];
  const ein = efwNum(employer.ein, 9);

  // RA — Submitter Record (512 chars)
  const ra =
    "RA" +
    ein +
    efwAlpha("", 8) + // User ID
    efwAlpha("", 4) + // Software vendor code
    efwAlpha("", 5) + // Blank
    "0" + // Resub indicator
    efwAlpha("", 6) + // Resub WFID
    "98" + // Software code (in-house)
    efwAlpha(employer.companyName, 57) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.city, 22) +
    efwAlpha(employer.state, 2) +
    efwAlpha(employer.zip.replace(/\D/g, ""), 5) +
    efwAlpha("", 4) +
    efwAlpha("", 5) +
    efwAlpha("", 23) +
    efwAlpha("", 15) +
    efwAlpha("", 2) +
    efwAlpha(employer.companyName, 57) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.city, 22) +
    efwAlpha(employer.state, 2) +
    efwAlpha(employer.zip.replace(/\D/g, ""), 5) +
    efwAlpha("", 4) +
    efwAlpha("", 5) +
    efwAlpha("", 23) +
    efwAlpha("", 15) +
    efwAlpha("", 2) +
    efwAlpha(employer.contactName, 27) +
    efwAlpha(employer.contactPhone.replace(/\D/g, ""), 15) +
    efwAlpha("", 5) +
    efwAlpha("", 3) +
    efwAlpha(employer.contactEmail, 40) +
    efwAlpha("", 3) +
    efwAlpha("", 10) +
    "L" + // Preparer code: self-prepared
    efwAlpha("", 12);
  lines.push(assertEfw2Line(ra));

  // RE — Employer Record (512 chars)
  const re =
    "RE" +
    efwNum(employer.taxYear, 4) +
    " " + // Agent indicator
    ein +
    efwAlpha("", 9) + // Agent EIN
    "0" + // Terminating business
    efwAlpha("", 4) + // Establishment
    efwAlpha("", 9) + // Other EIN
    efwAlpha(employer.companyName, 57) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.streetAddress, 22) +
    efwAlpha(employer.city, 22) +
    efwAlpha(employer.state, 2) +
    efwAlpha(employer.zip.replace(/\D/g, ""), 5) +
    efwAlpha("", 4) +
    "R" + // Kind of employer: regular
    efwAlpha("", 4) +
    efwAlpha("", 23) +
    efwAlpha("", 15) +
    efwAlpha("", 2) +
    "R" + // Employment code (Regular 941)
    " " + // Tax jurisdiction
    "0" + // Third-party sick pay
    efwAlpha(employer.contactName, 27) +
    efwAlpha(employer.contactPhone.replace(/\D/g, ""), 15) +
    efwAlpha("", 5) +
    efwAlpha("", 10) +
    efwAlpha(employer.contactEmail, 40) +
    efwAlpha("", 194);
  lines.push(assertEfw2Line(re));

  let totalWages = 0;
  let totalFed = 0;
  let totalSsWages = 0;
  let totalSsTax = 0;
  let totalMedWages = 0;
  let totalMedTax = 0;
  let total401k = 0;

  for (const emp of employees) {
    totalWages += emp.wages;
    totalFed += emp.federalTaxWithheld;
    totalSsWages += emp.socialSecurityWages;
    totalSsTax += emp.socialSecurityTax;
    totalMedWages += emp.medicareWages;
    totalMedTax += emp.medicareTax;
    total401k += emp.box12D ?? 0;

    // RW — Employee Wage Record (512 chars)
    const rw =
      "RW" +
      efwNum(emp.ssn, 9) +
      efwAlpha(emp.firstName, 15) +
      efwAlpha("", 15) + // Middle name
      efwAlpha(emp.lastName, 20) +
      efwAlpha("", 4) + // Suffix
      efwAlpha(emp.streetAddress, 22) +
      efwAlpha(emp.streetAddress, 22) +
      efwAlpha(emp.city, 22) +
      efwAlpha(emp.state, 2) +
      efwAlpha(emp.zip.replace(/\D/g, ""), 5) +
      efwAlpha("", 4) +
      efwAlpha("", 5) +
      efwAlpha("", 23) +
      efwAlpha("", 15) +
      efwAlpha("", 2) +
      efwCents(emp.wages) +
      efwCents(emp.federalTaxWithheld) +
      efwCents(emp.socialSecurityWages) +
      efwCents(emp.socialSecurityTax) +
      efwCents(emp.medicareWages) +
      efwCents(emp.medicareTax) +
      efwCents(0) + // SS tips
      efwCents(0) + // Blank
      efwCents(0) + // Dependent care
      efwCents(emp.box12D ?? 0) + // 401(k) Box 12 D
      efwCents(0) + // 403(b)
      efwCents(0) + // 408(k)(6)
      efwCents(0) + // 457(b)
      efwCents(0) + // 501(c)(18)(D)
      efwCents(0) + // Nonqualified plans
      efwCents(0) + // Nonqualified 457
      efwCents(emp.box12W ?? 0) + // Employer HSA (W)
      efwCents(emp.box12AA ?? 0) + // Roth 401(k) (AA)
      efwCents(emp.box12DD ?? 0) + // Health coverage (DD)
      efwAlpha("", 116);
    lines.push(assertEfw2Line(rw));

    // RS — State Wage Record (512 chars)
    const rs =
      "RS" +
      efwAlpha(emp.state, 2) +
      efwAlpha("", 5) +
      efwNum(emp.ssn, 9) +
      efwAlpha(emp.firstName, 15) +
      efwAlpha("", 15) +
      efwAlpha(emp.lastName, 20) +
      efwAlpha("", 4) +
      efwAlpha(emp.streetAddress, 22) +
      efwAlpha(emp.streetAddress, 22) +
      efwAlpha(emp.city, 22) +
      efwAlpha(emp.state, 2) +
      efwAlpha(emp.zip.replace(/\D/g, ""), 5) +
      efwAlpha("", 4) +
      efwAlpha("", 5) +
      efwAlpha("", 23) +
      efwAlpha("", 15) +
      efwAlpha("", 2) +
      efwAlpha("", 2) +
      efwAlpha("", 6) +
      efwCents(emp.stateWages ?? emp.wages) +
      efwCents(emp.stateTaxWithheld ?? 0) +
      efwAlpha("", 288);
    lines.push(assertEfw2Line(rs));
  }

  // RT — Total Record (512 chars)
  const rt =
    "RT" +
    efwNum(employees.length, 7) +
    efwCents(totalWages, 15) +
    efwCents(totalFed, 15) +
    efwCents(totalSsWages, 15) +
    efwCents(totalSsTax, 15) +
    efwCents(totalMedWages, 15) +
    efwCents(totalMedTax, 15) +
    efwCents(0, 15) +
    efwCents(0, 15) +
    efwCents(0, 15) +
    efwCents(total401k, 15) +
    efwAlpha("", 353);
  lines.push(assertEfw2Line(rt));

  // RF — Final Record (512 chars)
  const rf =
    "RF" +
    efwAlpha("", 5) +
    efwNum(employees.length, 9) +
    efwAlpha("", 496);
  lines.push(assertEfw2Line(rf));

  return {
    content: lines.join("\r\n") + "\r\n",
    recordCount: lines.length,
    employeeCount: employees.length,
    totalWages: roundMoney(totalWages),
  };
}

export type Iris1099NecRow = {
  taxYear: number;
  payerTin: string;
  payerName: string;
  payerAddress: string;
  payerCity: string;
  payerState: string;
  payerZip: string;
  recipientTin: string;
  recipientName: string;
  recipientAddress: string;
  recipientCity: string;
  recipientState: string;
  recipientZip: string;
  nonemployeeCompensation: number;
  federalIncomeTaxWithheld?: number;
  stateTaxWithheld?: number;
  stateCode?: string;
};

export function build1099NecIrisCsv(rows: Iris1099NecRow[]): string {
  const header = [
    "Tax Year",
    "Form Type",
    "Payer TIN",
    "Payer Name",
    "Payer Address",
    "Payer City",
    "Payer State",
    "Payer ZIP",
    "Recipient TIN",
    "Recipient Name",
    "Recipient Address",
    "Recipient City",
    "Recipient State",
    "Recipient ZIP",
    "Box 1 Nonemployee Compensation",
    "Box 4 Federal Income Tax Withheld",
    "Box 5 State Tax Withheld",
    "Box 6 State",
  ];
  const lines = [
    header.map((h) => csvCell(h)).join(","),
    ...rows.map((r) =>
      [
        r.taxYear,
        "1099-NEC",
        r.payerTin.replace(/\D/g, ""),
        r.payerName,
        r.payerAddress,
        r.payerCity,
        r.payerState,
        r.payerZip,
        r.recipientTin.replace(/\D/g, ""),
        r.recipientName,
        r.recipientAddress,
        r.recipientCity,
        r.recipientState,
        r.recipientZip,
        roundMoney(r.nonemployeeCompensation).toFixed(2),
        roundMoney(r.federalIncomeTaxWithheld ?? 0).toFixed(2),
        roundMoney(r.stateTaxWithheld ?? 0).toFixed(2),
        r.stateCode ?? r.recipientState,
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return lines.join("\n") + "\n";
}

export function build1099NecIrisJson(rows: Iris1099NecRow[]) {
  return {
    schema: `IRS-IRIS-1099-NEC-${rows[0]?.taxYear ?? 2027}`,
    generatedAt: new Date().toISOString(),
    formCount: rows.length,
    totalCompensation: roundMoney(rows.reduce((sum, r) => sum + r.nonemployeeCompensation, 0)),
    forms: rows.map((r) => ({
      taxYear: r.taxYear,
      formType: "1099-NEC",
      payer: {
        tin: r.payerTin.replace(/\D/g, ""),
        name: r.payerName,
        address: r.payerAddress,
        city: r.payerCity,
        state: r.payerState,
        zip: r.payerZip,
      },
      recipient: {
        tin: r.recipientTin.replace(/\D/g, ""),
        name: r.recipientName,
        address: r.recipientAddress,
        city: r.recipientCity,
        state: r.recipientState,
        zip: r.recipientZip,
      },
      boxes: {
        box1NonemployeeCompensation: roundMoney(r.nonemployeeCompensation),
        box4FederalIncomeTaxWithheld: roundMoney(r.federalIncomeTaxWithheld ?? 0),
        box5StateTaxWithheld: roundMoney(r.stateTaxWithheld ?? 0),
        box6State: r.stateCode ?? r.recipientState,
      },
    })),
  };
}

export function buildForm941EfilePayload(input: {
  ein: string;
  companyName: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  employeeCount: number;
  wagesTipsOtherComp: number;
  federalIncomeTaxWithheld: number;
  taxableSocialSecurityWages: number;
  taxableMedicareWages: number;
  additionalMedicareWages: number;
  totalDepositsForQuarter: number;
}) {
  const ssTax = roundMoney(input.taxableSocialSecurityWages * 0.124);
  const medTax = roundMoney(input.taxableMedicareWages * 0.029);
  const addMedTax = roundMoney(input.additionalMedicareWages * 0.009);
  const line5e = roundMoney(ssTax + medTax + addMedTax);
  const line6 = roundMoney(input.federalIncomeTaxWithheld + line5e);
  const balanceDue = roundMoney(Math.max(0, line6 - input.totalDepositsForQuarter));
  const overpayment = roundMoney(Math.max(0, input.totalDepositsForQuarter - line6));

  return {
    schema: `IRS-MeF-941-${input.year}`,
    generatedAt: new Date().toISOString(),
    employer: { ein: input.ein.replace(/\D/g, ""), name: input.companyName },
    taxPeriod: { year: input.year, quarter: input.quarter },
    lines: {
      line1EmployeeCount: input.employeeCount,
      line2WagesTipsOtherComp: roundMoney(input.wagesTipsOtherComp),
      line3FederalIncomeTaxWithheld: roundMoney(input.federalIncomeTaxWithheld),
      line5aTaxableSocialSecurityWages: roundMoney(input.taxableSocialSecurityWages),
      line5aSocialSecurityTax: ssTax,
      line5cTaxableMedicareWages: roundMoney(input.taxableMedicareWages),
      line5cMedicareTax: medTax,
      line5dAdditionalMedicareWages: roundMoney(input.additionalMedicareWages),
      line5dAdditionalMedicareTax: addMedTax,
      line5eTotalSocialSecurityAndMedicareTaxes: line5e,
      line6TotalTaxesBeforeAdjustments: line6,
      line13TotalDepositsForQuarter: roundMoney(input.totalDepositsForQuarter),
      line14BalanceDue: balanceDue,
      line15Overpayment: overpayment,
    },
  };
}

export function buildForm940EfilePayload(input: {
  ein: string;
  companyName: string;
  year: number;
  state: string;
  totalPaymentsToAllEmployees: number;
  paymentsExceedingFutaBase: number;
  futaTaxDepositedForYear: number;
}) {
  const taxableFutaWages = roundMoney(
    Math.max(0, input.totalPaymentsToAllEmployees - input.paymentsExceedingFutaBase),
  );
  const futaTaxBeforeAdjustments = roundMoney(taxableFutaWages * 0.006);
  const balanceDue = roundMoney(Math.max(0, futaTaxBeforeAdjustments - input.futaTaxDepositedForYear));
  const overpayment = roundMoney(Math.max(0, input.futaTaxDepositedForYear - futaTaxBeforeAdjustments));

  return {
    schema: `IRS-MeF-940-${input.year}`,
    generatedAt: new Date().toISOString(),
    employer: { ein: input.ein.replace(/\D/g, ""), name: input.companyName, state: input.state.toUpperCase() },
    taxYear: input.year,
    lines: {
      line3TotalPayments: roundMoney(input.totalPaymentsToAllEmployees),
      line5PaymentsExceeding7000: roundMoney(input.paymentsExceedingFutaBase),
      line7TotalTaxableFutaWages: taxableFutaWages,
      line8FutaTaxBeforeAdjustments: futaTaxBeforeAdjustments,
      line13FutaTaxDepositedForYear: roundMoney(input.futaTaxDepositedForYear),
      line14BalanceDue: balanceDue,
      line15Overpayment: overpayment,
    },
  };
}
