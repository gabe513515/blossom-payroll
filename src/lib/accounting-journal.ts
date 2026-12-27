import { csvCell } from "./csv";
import { roundMoney } from "./labor";

export type JournalStubInput = {
  departmentName: string;
  workerType: "w2" | "1099" | string;
  grossPay: number;
  netPay: number;
  federalWithholding: number;
  stateWithholding: number;
  employeeSocialSecurity: number;
  employeeMedicare: number;
  totalWithholding?: number;
};

export type JournalEntryLine = {
  date: string;
  reference: string;
  accountCode: string;
  accountName: string;
  department: string;
  memo: string;
  debit: number;
  credit: number;
};

export type AccountingJournalResult = {
  lines: JournalEntryLine[];
  totalDebits: number;
  totalCredits: number;
  balanced: boolean;
  csv: string;
};

function cents(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100);
}

function fromCents(value: number): number {
  return roundMoney(value / 100);
}

/**
 * Generates a balanced double-entry Accounting Journal Entry CSV for a finalized pay run.
 * Every debit equals every credit to the penny.
 */
export function buildAccountingJournal(input: {
  runId: number;
  periodStart: string;
  periodEnd: string;
  entryDate?: string;
  stubs: JournalStubInput[];
}): AccountingJournalResult {
  const entryDate = input.entryDate ?? input.periodEnd;
  const reference = `PAYRUN-${input.runId}`;
  const periodLabel = `Payroll ${input.periodStart} to ${input.periodEnd}`;

  type DeptBucket = {
    grossCents: number;
    employerFicaCents: number;
  };
  const deptBuckets = new Map<string, DeptBucket>();

  let fedTaxCents = 0;
  let stateTaxCents = 0;
  let empSsCents = 0;
  let empMedCents = 0;
  let erSsCents = 0;
  let erMedCents = 0;
  let otherDeductionsCents = 0;
  let netPayCents = 0;

  for (const stub of input.stubs) {
    const dept = stub.departmentName?.trim() || "General";
    const isContractor = stub.workerType === "1099";
    const gross = Math.max(0, cents(stub.grossPay));
    const net = Math.max(0, cents(stub.netPay));
    const fed = isContractor ? 0 : Math.max(0, cents(stub.federalWithholding));
    const state = Math.max(0, cents(stub.stateWithholding));
    const ss = isContractor ? 0 : Math.max(0, cents(stub.employeeSocialSecurity));
    const med = isContractor ? 0 : Math.max(0, cents(stub.employeeMedicare));

    // Employer matches employee Social Security and Medicare on W-2 wages
    const erSs = ss;
    const erMed = med;

    // Any residual difference between gross and (net + explicit taxes) represents
    // other withholdings / pre-tax or post-tax deductions so the journal stays 100% balanced.
    const explicitTaxes = fed + state + ss + med;
    const residual = gross - net - explicitTaxes;
    if (residual > 0) {
      otherDeductionsCents += residual;
    }

    fedTaxCents += fed;
    stateTaxCents += state;
    empSsCents += ss;
    empMedCents += med;
    erSsCents += erSs;
    erMedCents += erMed;
    netPayCents += net;

    const existing = deptBuckets.get(dept) ?? { grossCents: 0, employerFicaCents: 0 };
    existing.grossCents += gross;
    existing.employerFicaCents += erSs + erMed;
    deptBuckets.set(dept, existing);
  }

  const lines: JournalEntryLine[] = [];
  const sortedDepts = [...deptBuckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  for (const [dept, bucket] of sortedDepts) {
    if (bucket.grossCents > 0) {
      lines.push({
        date: entryDate,
        reference,
        accountCode: "6100",
        accountName: "Gross Wages Expense",
        department: dept,
        memo: `${periodLabel} - ${dept} gross wages`,
        debit: fromCents(bucket.grossCents),
        credit: 0,
      });
    }
    if (bucket.employerFicaCents > 0) {
      lines.push({
        date: entryDate,
        reference,
        accountCode: "6120",
        accountName: "Employer Payroll Tax Expense (FICA/Medicare)",
        department: dept,
        memo: `${periodLabel} - ${dept} employer FICA & Medicare`,
        debit: fromCents(bucket.employerFicaCents),
        credit: 0,
      });
    }
  }

  if (fedTaxCents > 0) {
    lines.push({
      date: entryDate,
      reference,
      accountCode: "2110",
      accountName: "Federal Income Tax Payable",
      department: "All",
      memo: `${periodLabel} - Federal income tax withheld`,
      debit: 0,
      credit: fromCents(fedTaxCents),
    });
  }

  if (stateTaxCents > 0) {
    lines.push({
      date: entryDate,
      reference,
      accountCode: "2120",
      accountName: "State Income Tax Payable",
      department: "All",
      memo: `${periodLabel} - State income tax withheld`,
      debit: 0,
      credit: fromCents(stateTaxCents),
    });
  }

  const totalFicaPayableCents = empSsCents + erSsCents + empMedCents + erMedCents;
  if (totalFicaPayableCents > 0) {
    lines.push({
      date: entryDate,
      reference,
      accountCode: "2130",
      accountName: "FICA & Medicare Tax Payable",
      department: "All",
      memo: `${periodLabel} - Employee & employer Social Security and Medicare`,
      debit: 0,
      credit: fromCents(totalFicaPayableCents),
    });
  }

  if (otherDeductionsCents > 0) {
    lines.push({
      date: entryDate,
      reference,
      accountCode: "2140",
      accountName: "Employee Payroll Deductions Payable",
      department: "All",
      memo: `${periodLabel} - Benefits, retirement, and other payroll withholdings`,
      debit: 0,
      credit: fromCents(otherDeductionsCents),
    });
  }

  if (netPayCents > 0) {
    lines.push({
      date: entryDate,
      reference,
      accountCode: "2100",
      accountName: "Net Payroll Payable",
      department: "All",
      memo: `${periodLabel} - Net employee & contractor pay`,
      debit: 0,
      credit: fromCents(netPayCents),
    });
  }

  const totalDebitCents = lines.reduce((sum, line) => sum + cents(line.debit), 0);
  const totalCreditCents = lines.reduce((sum, line) => sum + cents(line.credit), 0);

  // Guard against any rounding edge case where gross < net + explicitTaxes
  if (totalDebitCents !== totalCreditCents) {
    const diff = totalDebitCents - totalCreditCents;
    if (diff > 0) {
      lines.push({
        date: entryDate,
        reference,
        accountCode: "2190",
        accountName: "Payroll Rounding Adjustment",
        department: "All",
        memo: `${periodLabel} - Rounding adjustment`,
        debit: 0,
        credit: fromCents(diff),
      });
    } else {
      lines.push({
        date: entryDate,
        reference,
        accountCode: "6190",
        accountName: "Payroll Rounding Adjustment",
        department: "All",
        memo: `${periodLabel} - Rounding adjustment`,
        debit: fromCents(Math.abs(diff)),
        credit: 0,
      });
    }
  }

  const finalDebitCents = lines.reduce((sum, line) => sum + cents(line.debit), 0);
  const finalCreditCents = lines.reduce((sum, line) => sum + cents(line.credit), 0);

  const header = ["Date", "Reference", "Account Code", "Account Name", "Department", "Memo", "Debit", "Credit"];
  const csvRows = [
    header.map((h) => csvCell(h)).join(","),
    ...lines.map((line) =>
      [
        line.date,
        line.reference,
        line.accountCode,
        line.accountName,
        line.department,
        line.memo,
        line.debit > 0 ? line.debit.toFixed(2) : "",
        line.credit > 0 ? line.credit.toFixed(2) : "",
      ]
        .map((cell) => csvCell(cell))
        .join(","),
    ),
  ];

  return {
    lines,
    totalDebits: fromCents(finalDebitCents),
    totalCredits: fromCents(finalCreditCents),
    balanced: finalDebitCents === finalCreditCents,
    csv: csvRows.join("\n"),
  };
}

export function buildIifJournal(result: AccountingJournalResult): string {
  const header = "!TRNS\tDATE\tACCNT\tAMOUNT\tMEMO\n!SPL\tDATE\tACCNT\tAMOUNT\tMEMO\n!ENDTRNS";
  const rows: string[] = [header];
  const byRef = new Map<string, JournalEntryLine[]>();
  for (const line of result.lines) {
    const list = byRef.get(line.reference) ?? [];
    list.push(line);
    byRef.set(line.reference, list);
  }
  for (const [reference, lines] of byRef) {
    lines.forEach((line, index) => {
      const amount = line.debit > 0 ? line.debit : -line.credit;
      const kind = index === 0 ? "TRNS" : "SPL";
      rows.push(`${kind}\t${line.date}\t${line.accountName}\t${amount.toFixed(2)}\t${reference} ${line.memo}`);
    });
    rows.push("ENDTRNS");
  }
  return rows.join("\n");
}

export const DEFAULT_ACCOUNT_MAP = {
  wages: "6100",
  employerTax: "6110",
  cash: "1000",
  federalPayable: "2100",
  statePayable: "2110",
};

export function buildQuickBooksCsv(result: AccountingJournalResult): string {
  const header = ["JournalNo", "JournalDate", "AccountName", "Debits", "Credits", "Description", "Department"];
  const rows = [
    header.map((h) => csvCell(h)).join(","),
    ...result.lines.map((line) =>
      [
        line.reference,
        line.date,
        line.accountName,
        line.debit > 0 ? line.debit.toFixed(2) : "",
        line.credit > 0 ? line.credit.toFixed(2) : "",
        line.memo,
        line.department,
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return rows.join("\n") + "\n";
}

export function buildXeroJournalCsv(result: AccountingJournalResult): string {
  const header = [
    "*Narration",
    "*Date",
    "Description",
    "*AccountCode",
    "*TaxRate",
    "*Amount",
    "TrackingName1",
    "TrackingOption1",
  ];
  const rows = [
    header.map((h) => csvCell(h)).join(","),
    ...result.lines.map((line) => {
      const signed = line.debit > 0 ? line.debit : -line.credit;
      return [
        line.reference,
        line.date,
        line.memo,
        line.accountCode,
        "Tax Exempt",
        signed.toFixed(2),
        "Department",
        line.department,
      ]
        .map((c) => csvCell(c))
        .join(",");
    }),
  ];
  return rows.join("\n") + "\n";
}

export function buildNetSuiteJournalCsv(result: AccountingJournalResult, subsidiary = "Parent Company"): string {
  const header = [
    "External ID",
    "Date",
    "Memo",
    "Subsidiary",
    "Account",
    "Debit",
    "Credit",
    "Department",
    "Location",
  ];
  const rows = [
    header.map((h) => csvCell(h)).join(","),
    ...result.lines.map((line) =>
      [
        line.reference,
        line.date,
        line.memo,
        subsidiary,
        `${line.accountCode} ${line.accountName}`,
        line.debit > 0 ? line.debit.toFixed(2) : "",
        line.credit > 0 ? line.credit.toFixed(2) : "",
        line.department,
        line.department,
      ]
        .map((c) => csvCell(c))
        .join(","),
    ),
  ];
  return rows.join("\n") + "\n";
}
