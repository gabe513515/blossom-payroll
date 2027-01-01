import { addDays, payPeriodFor, startOfWeek } from "./dates";
import { roundHours, roundMoney } from "./labor";
import { capElectiveDeferral } from "./benefits-caps";
import { calculateGarnishments, disposableIncome, type GarnishmentOrder } from "./garnishments";
import { supplementalFederalTax } from "./payroll-extras";
import { mealPenaltyHours, tipMakeupPay } from "./state-labor";
import { calculatePayrollTax, MEDICARE_RATE, resolveTaxYear, SOCIAL_SECURITY_RATE } from "./tax";
import type { Employee, PayFrequency, PayStub, PayrollException, Timesheet } from "./types";
import { HttpError } from "./validate";

export type CompanyDeduction = {
  amount: number;
  percent: number;
  pretax: boolean;
};

export type OvertimeRules = {
  weeklyHours?: number;
  dailyHours?: number | null;
  dailyDoubleHours?: number | null;
  seventhDayOt?: boolean;
  multiplier?: number;
};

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
        : frequency === "semimonthly"
          ? "Semimonthly payroll uses the 1st-15th or the 16th-end of month."
          : frequency === "monthly"
            ? "Monthly payroll uses a calendar month."
            : "Biweekly payroll uses a two-week pay period.",
    );
  }
}

export function extraWithholdingForPeriod(extra: number | undefined): number {
  const value = extra ?? 0;
  if (value <= 0) return 0;
  return roundMoney(value);
}

export function deductionAmount(grossPay: number, deductions: CompanyDeduction[]): { pretax: number; posttax: number; total: number } {
  let pretax = 0;
  let posttax = 0;
  for (const deduction of deductions) {
    const percent = deduction.percent > 1 ? deduction.percent / 100 : deduction.percent;
    const value = roundMoney(Math.max(0, deduction.amount) + Math.max(0, grossPay) * Math.max(0, percent));
    if (deduction.pretax) pretax += value;
    else posttax += value;
  }
  pretax = roundMoney(pretax);
  posttax = roundMoney(posttax);
  return { pretax, posttax, total: roundMoney(pretax + posttax) };
}

export function splitOvertimeHours(
  dayHours: Array<{ date: string; hours: number }>,
  consumedBefore: Array<{ date: string; hours: number }>,
  rules: OvertimeRules = {},
): { regularHours: number; overtimeHours: number; doubleTimeHours: number } {
  const weeklyHours = rules.weeklyHours ?? 40;
  const dailyHours = rules.dailyHours ?? null;
  const dailyDoubleHours = rules.dailyDoubleHours ?? null;
  const byWeek = new Map<string, Array<{ date: string; hours: number; paying: boolean }>>();

  function add(date: string, hours: number, paying: boolean) {
    const week = startOfWeek(date);
    const list = byWeek.get(week) ?? [];
    const existing = list.find((row) => row.date === date && row.paying === paying);
    if (existing) existing.hours += hours;
    else list.push({ date, hours, paying });
    byWeek.set(week, list);
  }

  for (const row of consumedBefore) add(row.date, row.hours, false);
  for (const row of dayHours) add(row.date, row.hours, true);

  let regularHours = 0;
  let overtimeHours = 0;
  let doubleTimeHours = 0;
  for (const rows of byWeek.values()) {
    const dates = [...new Set(rows.map((row) => row.date))].sort();
    let weekRegularPool = 0;
    let payingDailyOt = 0;
    let payingDailyDt = 0;
    let payingStraight = 0;
    const workedDates = dates.filter((date) => rows.filter((row) => row.date === date).reduce((sum, row) => sum + row.hours, 0) > 0);
    for (const date of dates) {
      const hours = rows.filter((row) => row.date === date).reduce((sum, row) => sum + row.hours, 0);
      const payingHours = rows.filter((row) => row.date === date && row.paying).reduce((sum, row) => sum + row.hours, 0);
      const seventh = Boolean(rules.seventhDayOt) && workedDates.length >= 7 && date === workedDates[6];
      const dtThreshold = dailyDoubleHours != null && dailyDoubleHours > 0 ? dailyDoubleHours : null;
      const dailyDt = dtThreshold != null ? Math.max(0, hours - dtThreshold) : seventh ? Math.max(0, hours - 8) : 0;
      const otThreshold = seventh ? 0 : dailyHours;
      const dailyOtBase = otThreshold != null && otThreshold > 0 ? Math.max(0, hours - otThreshold) : seventh ? Math.min(hours, 8) : 0;
      const dailyOt = Math.max(0, dailyOtBase - dailyDt);
      const straight = Math.max(0, hours - dailyOt - dailyDt);
      const payingDaily = hours > 0 ? dailyOt * (payingHours / hours) : 0;
      const payingDt = hours > 0 ? dailyDt * (payingHours / hours) : 0;
      const payingStraightDay = payingHours - payingDaily - payingDt;
      payingDailyOt += payingDaily;
      payingDailyDt += payingDt;
      payingStraight += payingStraightDay;
      weekRegularPool += straight;
    }
    const consumedStraight = weekRegularPool - payingStraight;
    const remainingRegular = Math.max(0, weeklyHours - consumedStraight);
    const payingRegular = Math.min(payingStraight, remainingRegular);
    regularHours += payingRegular;
    overtimeHours += payingDailyOt + Math.max(0, payingStraight - payingRegular);
    doubleTimeHours += payingDailyDt;
  }

  return {
    regularHours: roundHours(regularHours),
    overtimeHours: roundHours(overtimeHours),
    doubleTimeHours: roundHours(doubleTimeHours),
  };
}

export function splitStateOvertimeHours(
  dayHours: Array<{ date: string; hours: number }>,
  consumedBefore: Array<{ date: string; hours: number }>,
  rules: OvertimeRules = {},
) {
  return splitOvertimeHours(dayHours, consumedBefore, rules);
}

export function buildPayStubs(
  employees: Employee[],
  payable: Timesheet[],
  weekTimesheets: Timesheet[],
  alreadyPaid: Set<string>,
  periodEnd: string,
  options?: {
    companyTaxState?: string;
    ytdSocialSecurityWages?: Map<number, number>;
    /** Medicare wages paid earlier this calendar year, used for 0.9% Additional Medicare Tax. */
    ytdMedicareWages?: Map<number, number>;
    overtime?: OvertimeRules;
    deductions?: CompanyDeduction[];
    garnishments?: Map<number, GarnishmentOrder[]>;
    extras?: Map<number, { bonus: number; commission: number; reimbursement: number; flat22: boolean }>;
    ytdRetirement?: Map<number, number>;
    ytdSupplemental?: Map<number, number>;
    companyLocality?: string;
    payDate?: string;
    taxYear?: number;
  },
): PayStub[] {
  const approved = payable.filter(
    (row) => row.status === "approved" && !alreadyPaid.has(paidKey(row.employeeId, row.workDate)),
  );
  const stubs: PayStub[] = [];
  const overtime = options?.overtime ?? {};
  const multiplier = overtime.multiplier ?? 1.5;
  const deductions = options?.deductions ?? [];
  const taxYear = resolveTaxYear({ taxYear: options?.taxYear, payDate: options?.payDate ?? periodEnd });

  for (const employee of employees) {
    const rows = approved.filter((row) => row.employeeId === employee.id);
    if (rows.length === 0) continue;

    const weeks = new Map<string, Timesheet[]>();
    let tips = 0;
    let cashTips = 0;
    let chargedTips = 0;
    for (const row of rows) {
      const week = startOfWeek(row.workDate);
      const list = weeks.get(week) ?? [];
      list.push(row);
      weeks.set(week, list);
      const rowCash = Number(row.cashTips ?? 0);
      const rowCharged = Number(row.chargedTips ?? 0);
      cashTips += rowCash;
      chargedTips += rowCharged;
      tips += rowCash + rowCharged > 0 ? rowCash + rowCharged : row.tips;
    }

    const payingDays = new Map<string, number>();
    for (const row of rows) {
      payingDays.set(row.workDate, (payingDays.get(row.workDate) ?? 0) + row.paidHours);
    }
    const consumedDays = new Map<string, number>();
    for (const row of weekTimesheets) {
      if (row.employeeId !== employee.id || row.status !== "approved" || row.workDate > periodEnd) continue;
      if (rows.some((paying) => paying.id === row.id)) continue;
      if (!weeks.has(startOfWeek(row.workDate))) continue;
      consumedDays.set(row.workDate, (consumedDays.get(row.workDate) ?? 0) + row.paidHours);
    }

    const split = splitOvertimeHours(
      [...payingDays.entries()].map(([date, hours]) => ({ date, hours })),
      [...consumedDays.entries()].map(([date, hours]) => ({ date, hours })),
      overtime,
    );

    const regularHours = split.regularHours;
    const overtimeHours = split.overtimeHours;
    const doubleTimeHours = split.doubleTimeHours;
    const extra = options?.extras?.get(employee.id);
    const bonusPay = roundMoney(extra?.bonus ?? 0);
    const commissionPay = roundMoney(extra?.commission ?? 0);
    const reimbursementPay = roundMoney(extra?.reimbursement ?? 0);
    const cashTipsTotal = roundMoney(cashTips);
    const chargedTipsTotal = roundMoney(chargedTips);
    const tipTotal = roundMoney(tips);
    const straightEarnings = rows.reduce((sum, row) => sum + row.paidHours * (row.payRate || employee.payRate), 0);
    const paidHoursTotal = regularHours + overtimeHours + doubleTimeHours;
    const blendedRate =
      paidHoursTotal > 0
        ? (straightEarnings + bonusPay + commissionPay) / paidHoursTotal
        : employee.payRate;
    const regularPay = roundMoney(regularHours * blendedRate);
    const overtimePay = roundMoney(overtimeHours * blendedRate * multiplier);
    const doubleTimePay = roundMoney(doubleTimeHours * blendedRate * 2);
    const workState = employee.worksiteState || employee.taxState || options?.companyTaxState || "";
    const missedMealHours = employee.workerType === "1099"
      ? 0
      : rows.reduce(
          (sum, row) => sum + mealPenaltyHours(row.paidHours, row.breakMinutes >= 30, workState),
          0,
        );
    const mealPenaltyPay = roundMoney(missedMealHours * blendedRate);
    const tipMakeup = employee.tipCredit || employee.isTipped
      ? tipMakeupPay({
          hours: paidHoursTotal,
          cashWage: employee.tippedWage ?? employee.payRate,
          tips: tipTotal,
          cashTips: cashTipsTotal,
          chargedTips: chargedTipsTotal,
          state: workState,
          minimumWage: employee.worksiteMinWage ?? undefined,
        })
      : 0;
    const grossPay = roundMoney(
      regularPay + overtimePay + doubleTimePay + tipTotal + bonusPay + commissionPay + reimbursementPay + mealPenaltyPay + tipMakeup,
    );
    const isContractor = employee.workerType === "1099";
    const eligibleWages = isContractor ? 0 : roundMoney(regularPay + overtimePay + doubleTimePay + bonusPay + commissionPay + mealPenaltyPay);
    const retirementEmployee = isContractor
      ? 0
      : capElectiveDeferral(roundMoney(eligibleWages * employee.retirementRate), options?.ytdRetirement?.get(employee.id) ?? 0, 40, taxYear);
    const retirementEmployer = isContractor ? 0 : employee.retirementRate > 0 ? roundMoney(Math.min(eligibleWages * 0.03, retirementEmployee)) : 0;
    const deducted = isContractor ? { pretax: 0, posttax: 0, total: 0 } : deductionAmount(grossPay, deductions);
    const taxable = isContractor ? 0 : roundMoney(Math.max(0, grossPay - reimbursementPay - retirementEmployee - deducted.pretax));
    const filingStatus = employee.w4FilingStatus === "married_higher" ? "single" : employee.w4FilingStatus || "single";
    const tax = calculatePayrollTax({
      taxableWages: taxable,
      taxYear,
      payDate: options?.payDate,
      payFrequency: employee.payFrequency,
      workerType: isContractor ? "1099" : "w2",
      filingStatus,
      extraWithholding: extraWithholdingForPeriod(employee.w4ExtraWithholding),
      multipleJobs: Boolean(employee.w4MultipleJobs) || employee.w4FilingStatus === "married_higher",
      dependentsAmount: employee.w4DependentsAmount ?? 0,
      otherIncome: employee.w4OtherIncome ?? 0,
      deductions: employee.w4Deductions ?? 0,
      exempt: Boolean(employee.w4Exempt),
      state: workState,
      locality: employee.locality || options?.companyLocality || "",
      ytdSocialSecurityWages: options?.ytdSocialSecurityWages?.get(employee.id) ?? 0,
      ytdMedicareWages:
        options?.ytdMedicareWages?.get(employee.id) ?? options?.ytdSocialSecurityWages?.get(employee.id) ?? 0,
      federalOverride: employee.federalWithholdingOverride,
      stateOverride: employee.stateWithholdingOverride,
      socialSecurityOverride: employee.ssWithholdingOverride,
      medicareOverride: employee.medicareWithholdingOverride,
      legacyRate: employee.flatWithholdingOverride ? employee.withholdingRate : 0,
    });
    const federal =
      extra?.flat22 && bonusPay > 0
        ? roundMoney(
            tax.federal -
              (taxable > 0 ? (bonusPay / Math.max(taxable, bonusPay)) * tax.federal : 0) +
              supplementalFederalTax(bonusPay, true, 0, options?.ytdSupplemental?.get(employee.id) ?? 0),
          )
        : tax.federal;
    const taxTotal = roundMoney(tax.total - tax.federal + federal);
    const disposable = disposableIncome(grossPay, taxTotal + retirementEmployee + deducted.pretax);
    const garnished = calculateGarnishments(options?.garnishments?.get(employee.id) ?? [], disposable);
    const garnishmentTotal = roundMoney(garnished.reduce((sum, row) => sum + row.amount, 0));
    const withholding = taxTotal;

    stubs.push({
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      workerType: isContractor ? "1099" : "w2",
      role: employee.role,
      departmentName: employee.departmentName,
      regularHours: roundHours(regularHours),
      overtimeHours: roundHours(overtimeHours),
      doubleTimeHours: roundHours(doubleTimeHours),
      doubleTimePay,
      payRate: roundMoney(blendedRate),
      regularPay,
      overtimePay,
      tips: tipTotal,
      cashTips: cashTipsTotal,
      chargedTips: chargedTipsTotal,
      worksiteId: employee.worksiteId ?? null,
      departmentId: employee.departmentId ?? null,
      bonusPay,
      commissionPay,
      reimbursementPay,
      mealPenaltyPay,
      tipMakeupPay: tipMakeup,
      grossPay,
      withholdingRate: employee.withholdingRate,
      withholding,
      federalWithholding: federal,
      stateWithholding: tax.state,
      localWithholding: tax.local,
      sdiWithholding: tax.sdi,
      pfmlWithholding: tax.pfml,
      socialSecurity: tax.socialSecurity,
      medicare: tax.medicare,
      additionalMedicare: tax.additionalMedicare,
      garnishmentTotal,
      eligibleWages,
      retirementRate: employee.retirementRate,
      retirementEmployee,
      retirementEmployer,
      otherDeductions: deducted.total,
      netPay: roundMoney(grossPay - withholding - retirementEmployee - deducted.total - garnishmentTotal),
      garnishmentLines: garnished.map((row) => ({ id: row.order.id, amount: row.amount, payee: row.order.payee })),
    });
  }

  return stubs.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

export function employerTaxTotals(stubs: PayStub[]): { socialSecurity: number; medicare: number; match: number; total: number } {
  const w2Stubs = stubs.filter((stub) => stub.workerType !== "1099");
  const socialSecurity = roundMoney(w2Stubs.reduce((sum, stub) => sum + (stub.socialSecurity ?? 0), 0));
  const medicare = roundMoney(w2Stubs.reduce((sum, stub) => sum + (stub.medicare ?? 0), 0));
  const match = roundMoney(w2Stubs.reduce((sum, stub) => sum + stub.retirementEmployer, 0));
  return { socialSecurity, medicare, match, total: roundMoney(socialSecurity + medicare + match) };
}

export function payrollCashNeeded(stubs: PayStub[]): number {
  const net = stubs.reduce((sum, stub) => sum + stub.netPay, 0);
  const employeeTaxes = stubs.reduce((sum, stub) => sum + stub.withholding, 0);
  const retirementEmployee = stubs.reduce((sum, stub) => sum + stub.retirementEmployee, 0);
  const other = stubs.reduce((sum, stub) => sum + (stub.otherDeductions ?? 0), 0);
  const employer = employerTaxTotals(stubs);
  return roundMoney(net + employeeTaxes + retirementEmployee + other + employer.total);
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

export { MEDICARE_RATE, SOCIAL_SECURITY_RATE };
