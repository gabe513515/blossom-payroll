import { addDays, payPeriodFor, startOfWeek } from "./dates";
import { roundHours, roundMoney } from "./labor";
import { calculatePayrollTax } from "./tax";
import type { Employee, PayFrequency, PayStub, PayrollException, Timesheet } from "./types";
import { HttpError } from "./validate";

export function paidKey(employeeId: number, workDate: string): string {
  return `${employeeId}:${workDate}`;
}

export function assertPayWindow(start: string, end: string, frequency: PayFrequency) {
  const period = payPeriodFor(start, frequency);
  if (period.start !== start || period.end !== end) {
    throw new HttpError(
      400,
      frequency === "weekly"
        ? "Weekly payroll uses a Monday-to-Sunday pay period."
        : "Biweekly payroll uses a two-week pay period.",
    );
  }
}

export function extraWithholdingForPeriod(extra: number | undefined, taxableWages: number): number {
  const value = extra ?? 0;
  if (value <= 0) return 0;
  // Onboarding stores extra withholding as a percent of taxable wages (0-50).
  if (value <= 50) return roundMoney(taxableWages * (value / 100));
  return roundMoney(value);
}

export function buildPayStubs(
  employees: Employee[],
  payable: Timesheet[],
  weekTimesheets: Timesheet[],
  alreadyPaid: Set<string>,
  periodEnd: string,
  options?: { companyTaxState?: string; ytdSocialSecurityWages?: Map<number, number> },
): PayStub[] {
  const approved = payable.filter(
    (row) => row.status === "approved" && !alreadyPaid.has(paidKey(row.employeeId, row.workDate)),
  );
  const stubs: PayStub[] = [];

  for (const employee of employees) {
    const rows = approved.filter((row) => row.employeeId === employee.id);
    if (rows.length === 0) continue;

    const weeks = new Map<string, Timesheet[]>();
    let tips = 0;
    for (const row of rows) {
      const week = startOfWeek(row.workDate);
      const list = weeks.get(week) ?? [];
      list.push(row);
      weeks.set(week, list);
      tips += row.tips;
    }

    let regularHours = 0;
    let overtimeHours = 0;
    for (const [week, weekRows] of weeks) {
      const payingHours = weekRows.reduce((sum, row) => sum + row.paidHours, 0);
      const consumedBefore = weekTimesheets
        .filter(
          (row) =>
            row.employeeId === employee.id &&
            row.status === "approved" &&
            startOfWeek(row.workDate) === week &&
            row.workDate <= periodEnd &&
            !weekRows.some((paying) => paying.id === row.id),
        )
        .reduce((sum, row) => sum + row.paidHours, 0);
      const remainingRegular = Math.max(0, 40 - consumedBefore);
      regularHours += Math.min(payingHours, remainingRegular);
      overtimeHours += Math.max(0, payingHours - remainingRegular);
    }

    const regularPay = roundMoney(regularHours * employee.payRate);
    const overtimePay = roundMoney(overtimeHours * employee.payRate * 1.5);
    const tipTotal = roundMoney(tips);
    const grossPay = roundMoney(regularPay + overtimePay + tipTotal);
    const eligibleWages = roundMoney(regularPay + overtimePay);
    const retirementEmployee = roundMoney(eligibleWages * employee.retirementRate);
    const retirementEmployer = employee.retirementRate > 0 ? roundMoney(eligibleWages * 0.03) : 0;
    const taxable = roundMoney(grossPay - retirementEmployee);
    const filingStatus = employee.w4FilingStatus === "married_higher" ? "single" : employee.w4FilingStatus || "single";
    const tax = calculatePayrollTax({
      taxableWages: taxable,
      payFrequency: employee.payFrequency,
      filingStatus,
      extraWithholding: extraWithholdingForPeriod(employee.w4ExtraWithholding, taxable),
      state: employee.taxState || options?.companyTaxState || "",
      ytdSocialSecurityWages: options?.ytdSocialSecurityWages?.get(employee.id) ?? 0,
      federalOverride: employee.federalWithholdingOverride,
      stateOverride: employee.stateWithholdingOverride,
      socialSecurityOverride: employee.ssWithholdingOverride,
      medicareOverride: employee.medicareWithholdingOverride,
      legacyRate: employee.flatWithholdingOverride ? employee.withholdingRate : 0,
    });
    const withholding = tax.total;

    stubs.push({
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      role: employee.role,
      departmentName: employee.departmentName,
      regularHours: roundHours(regularHours),
      overtimeHours: roundHours(overtimeHours),
      payRate: employee.payRate,
      regularPay,
      overtimePay,
      tips: tipTotal,
      grossPay,
      withholdingRate: employee.withholdingRate,
      withholding,
      federalWithholding: tax.federal,
      stateWithholding: tax.state,
      socialSecurity: tax.socialSecurity,
      medicare: tax.medicare,
      eligibleWages,
      retirementRate: employee.retirementRate,
      retirementEmployee,
      retirementEmployer,
      netPay: roundMoney(grossPay - withholding - retirementEmployee),
    });
  }

  return stubs.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

export function payrollExceptions(timesheets: Timesheet[]): PayrollException[] {
  return timesheets
    .filter((row) => row.status !== "approved")
    .map((row) => ({
      timesheetId: row.id,
      employeeName: row.employeeName,
      workDate: row.workDate,
      status: row.status,
      reason:
        row.status === "flagged"
          ? "Flagged timesheet must be resolved before payroll."
          : "Timesheet is still waiting for approval.",
    }));
}

export function paydayFor(periodEnd: string, frequency: PayFrequency = "biweekly", offsetDays = 5): string {
  void frequency;
  return addDays(periodEnd, offsetDays);
}
