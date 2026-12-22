import { addDays, payPeriodFor, startOfWeek } from "./dates";
import { roundHours, roundMoney } from "./labor";
import type { Employee, PayFrequency, PayStub, PayrollException, Timesheet } from "./types";
import { HttpError } from "./validate";

export function paidKey(employeeId: number, workDate: string): string {
  return `${employeeId}:${workDate}`;
}

export function assertPayWindow(start: string, end: string, frequency: PayFrequency) {
  if (frequency === "daily") {
    if (start !== end) throw new HttpError(400, "Daily pay covers one work day.");
    return;
  }
  const period = payPeriodFor(start);
  if (period.start !== start || period.end !== end) {
    throw new HttpError(400, "Biweekly payroll uses a two-week pay period.");
  }
}

export function buildPayStubs(
  employees: Employee[],
  payable: Timesheet[],
  weekTimesheets: Timesheet[],
  alreadyPaid: Set<string>,
  periodEnd: string,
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
    const withholding = roundMoney((grossPay - retirementEmployee) * employee.withholdingRate);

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

export function dailyWeekExceptions(
  weekTimesheets: Timesheet[],
  day: string,
  employeeIds: Set<number>,
): PayrollException[] {
  const weekStart = startOfWeek(day);
  const workingToday = new Set(
    weekTimesheets.filter((row) => row.workDate === day && employeeIds.has(row.employeeId)).map((row) => row.employeeId),
  );
  return weekTimesheets
    .filter(
      (row) =>
        workingToday.has(row.employeeId) &&
        row.workDate >= weekStart &&
        row.workDate < day &&
        row.status !== "approved",
    )
    .map((row) => ({
      timesheetId: row.id,
      employeeName: row.employeeName,
      workDate: row.workDate,
      status: row.status,
      reason: "An earlier timesheet this week must be approved before daily pay, so overtime stays accurate.",
    }));
}

export function paydayFor(periodEnd: string, frequency: PayFrequency = "biweekly"): string {
  return addDays(periodEnd, frequency === "daily" ? 1 : 5);
}
