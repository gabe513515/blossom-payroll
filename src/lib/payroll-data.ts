import { approvedUnpaidReimbursementsByEmployee } from "./expenses";
import { addDays, businessToday, startOfWeek } from "./dates";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import {
  assertPayWindow,
  buildPayStubs,
  employerTaxTotals,
  paidKey,
  paydayFor,
  payrollCashNeeded,
  payrollExceptions,
  type CompanyDeduction,
} from "./payroll";
import { readAutoPayrollStatus } from "./auto-payroll";
import { estimateSuta, normalizeSutaRate } from "./suta";
import { listGarnishments } from "./garnishments";
import { listSupplemental } from "./payroll-extras";
import { approvedPtoHoursForPeriod } from "./pto";
import { laborProfileFor } from "./state-labor";
import { getCompanyProfile, listEmployees, listTimesheets } from "./queries";
import { getTimekeepingConfig } from "./timekeeping";
import type { PayFrequency, PayStub } from "./types";

type RunRow = {
  id: number;
  period_start: string;
  period_end: string;
  pay_frequency: string;
  status: "processed" | "paid";
  gross_total: string | number;
  net_total: string | number;
  processed_at: string;
  paid_at: string | null;
};

type StubRow = {
  employee_id: number;
  employee_name: string;
  worker_type?: string;
  role: string;
  department_name: string;
  regular_hours: string | number;
  overtime_hours: string | number;
  pay_rate: string | number;
  regular_pay: string | number;
  overtime_pay: string | number;
  tips: string | number;
  gross_pay: string | number;
  withholding: string | number;
  net_pay: string | number;
  withholding_rate: string | number;
  eligible_wages: string | number;
  retirement_rate: string | number;
  retirement_employee: string | number;
  retirement_employer: string | number;
  federal_withholding?: string | number;
  state_withholding?: string | number;
  social_security?: string | number;
  medicare?: string | number;
  additional_medicare?: string | number | null;
  other_deductions?: string | number;
  local_withholding?: string | number | null;
  sdi_withholding?: string | number | null;
  pfml_withholding?: string | number | null;
  double_time_hours?: string | number | null;
  double_time_pay?: string | number | null;
  bonus_pay?: string | number | null;
  commission_pay?: string | number | null;
  reimbursement_pay?: string | number | null;
  garnishment_total?: string | number | null;
  meal_penalty_pay?: string | number | null;
  tip_makeup_pay?: string | number | null;
};

export type PayrollWarning = {
  employeeId: number;
  employeeName: string;
  kind: "direct_deposit" | "w4" | "geofence" | "tax_state" | "variance" | "negative_net" | "zero_hours" | "unknown_state";
  detail: string;
  href: string;
};

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

async function companyDeductions(companyId: number): Promise<CompanyDeduction[]> {
  const rows = await sql<{ amount: string | number; percent: string | number; pretax: boolean | number }>(
    "select amount, percent, pretax from company_deductions where company_id = $1",
    [companyId],
  );
  return rows.map((row) => ({
    amount: num(row.amount),
    percent: num(row.percent),
    pretax: row.pretax === true || row.pretax === 1,
  }));
}

export async function listPaidDates(companyId: number): Promise<Set<string>> {
  const rows = await sql<{ employee_id: number; period_start: string; period_end: string }>(
    `select s.employee_id, r.period_start::text as period_start, r.period_end::text as period_end
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and r.status <> 'voided'`,
    [companyId],
  );
  const paid = new Set<string>();
  for (const row of rows) {
    const start = row.period_start.slice(0, 10);
    const end = row.period_end.slice(0, 10);
    let cursor = start;
    while (cursor <= end) {
      paid.add(paidKey(row.employee_id, cursor));
      cursor = addDays(cursor, 1);
    }
  }
  return paid;
}

export async function previewPayroll(
  companyId: number,
  start: string,
  end: string,
  frequency: PayFrequency,
  payDate?: string,
) {
  assertPayWindow(start, end, frequency);
  const effectivePayDate = payDate ?? paydayFor(end, frequency);
  const year = effectivePayDate.slice(0, 4);
  const [employees, timesheets, weekTimesheets, alreadyPaid, company, ytdRows, priorYearRows, timekeeping, deductions] = await Promise.all([
    listEmployees(companyId),
    listTimesheets(companyId, start, end),
    listTimesheets(companyId, startOfWeek(start), end),
    listPaidDates(companyId),
    getCompanyProfile(companyId),
    sql<{ employee_id: number; wages: string | number }>(
      `select s.employee_id, coalesce(sum(s.gross_pay - s.retirement_employee), 0) as wages
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where r.company_id = $1
         and r.status <> 'voided'
         and r.period_end >= $2
         and r.period_end < $3
       group by s.employee_id`,
      [companyId, `${year}-01-01`, `${Number(year) + 1}-01-01`],
    ),
    sql<{ employee_id: number; medicare_wages: string | number; gross: string | number }>(
      `select s.employee_id,
              coalesce(sum(s.gross_pay - s.retirement_employee), 0) as medicare_wages,
              coalesce(sum(s.gross_pay), 0) as gross
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where r.company_id = $1
         and r.status <> 'voided'
         and r.period_end >= $2
         and r.period_end < $3
       group by s.employee_id`,
      [companyId, `${year}-01-01`, start],
    ),
    getTimekeepingConfig(companyId),
    companyDeductions(companyId),
  ]);
  const ytdSocialSecurityWages = new Map<number, number>();
  const yearNum = Number(year);
  for (const employee of employees) {
    if (employee.priorYtdYear === yearNum && (employee.priorYtdSsWages ?? 0) > 0) {
      ytdSocialSecurityWages.set(employee.id, employee.priorYtdSsWages ?? 0);
    }
  }
  for (const row of ytdRows) {
    ytdSocialSecurityWages.set(row.employee_id, (ytdSocialSecurityWages.get(row.employee_id) ?? 0) + num(row.wages));
  }
  // Year-to-date wages before this pay period, matching the federal deposit worksheet:
  // prior-provider gross wages (when recorded for this year) plus earlier Blossom runs.
  const ytdMedicareWages = new Map<number, number>();
  const ytdGrossWages = new Map<number, number>();
  const ytdRetirement = new Map<number, number>();
  const retirementRows = await sql<{ employee_id: number; deferred: string | number }>(
    `select s.employee_id, coalesce(sum(s.retirement_employee), 0) as deferred
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and r.status <> 'voided' and r.period_end >= $2 and r.period_end < $3
     group by s.employee_id`,
    [companyId, `${year}-01-01`, start],
  ).catch(() => []);
  for (const row of retirementRows) ytdRetirement.set(row.employee_id, num(row.deferred));
  for (const employee of employees) {
    if (employee.priorYtdYear === yearNum && (employee.priorYtdGross ?? 0) > 0) {
      ytdMedicareWages.set(employee.id, employee.priorYtdGross ?? 0);
      ytdGrossWages.set(employee.id, employee.priorYtdGross ?? 0);
    }
  }
  for (const row of priorYearRows) {
    ytdMedicareWages.set(row.employee_id, (ytdMedicareWages.get(row.employee_id) ?? 0) + Math.max(0, num(row.medicare_wages)));
    ytdGrossWages.set(row.employee_id, (ytdGrossWages.get(row.employee_id) ?? 0) + Math.max(0, num(row.gross)));
  }
  const included = employees.filter(
    (employee) =>
      employee.status !== "inactive" &&
      (employee.status !== "terminated" || Boolean(employee.includeInFinalPay)),
  );
  const includedIds = new Set(included.map((employee) => employee.id));
  const periodRows = timesheets.filter((row) => includedIds.has(row.employeeId));
  const unpaidRows = periodRows.filter((row) => !alreadyPaid.has(paidKey(row.employeeId, row.workDate)));
  const exceptions = payrollExceptions(unpaidRows);
  // POS card tips recorded by a cashier who is linked to an employee record flow into that employee's pay.
  // They are added to one unpaid approved timesheet in the period, so tips are paid and taxed with wages.
  const payableRows = unpaidRows.map((row) => ({ ...row }));
  try {
    const tipRows = await sql<{ employee_id: number; created_at: string; tip_cents: number | string }>(
      "select cashier_employee_id as employee_id, created_at::text as created_at, tip_cents from pos_sales where company_id = $1 and status = 'completed' and tip_cents > 0 and cashier_employee_id is not null",
      [companyId],
    );
    const { businessDateOf } = await import("./dates");
    const tipsByEmployee = new Map<number, number>();
    for (const row of tipRows) {
      const day = businessDateOf(String(row.created_at));
      if (day < start || day > end) continue;
      const id = Number(row.employee_id);
      tipsByEmployee.set(id, (tipsByEmployee.get(id) ?? 0) + Number(row.tip_cents) / 100);
    }
    for (const [employeeId, tips] of tipsByEmployee) {
      const target = payableRows.find(
        (row) => row.employeeId === employeeId && row.status === "approved" && !alreadyPaid.has(paidKey(row.employeeId, row.workDate)),
      );
      if (target) target.tips = Math.round((Number(target.tips) + tips) * 100) / 100;
    }
  } catch {
    // POS tables or columns may not exist for older databases; payroll still runs on timesheet tips.
  }
  const profile = laborProfileFor(company.tax_state ?? "");
  const garnishments = new Map<number, Awaited<ReturnType<typeof listGarnishments>>>();
  const extras = new Map<number, { bonus: number; commission: number; reimbursement: number; flat22: boolean }>();
  try {
    for (const employee of included) {
      garnishments.set(employee.id, await listGarnishments(companyId, employee.id));
    }
    for (const row of await listSupplemental(companyId)) {
      const current = extras.get(row.employee_id) ?? { bonus: 0, commission: 0, reimbursement: 0, flat22: false };
      const amount = Number(row.amount);
      if (row.kind === "bonus") current.bonus += amount;
      if (row.kind === "commission") current.commission += amount;
      if (row.kind === "reimbursement") current.reimbursement += amount;
      if (row.supplemental_flat_22 === true || row.supplemental_flat_22 === 1) current.flat22 = true;
      extras.set(row.employee_id, current);
    }
    // Approved unpaid expense & mileage reimbursements flow into the next payroll as non-taxable reimbursements.
    const approvedExpenses = await approvedUnpaidReimbursementsByEmployee(companyId);
    for (const [empId, reimbTotal] of approvedExpenses) {
      const current = extras.get(empId) ?? { bonus: 0, commission: 0, reimbursement: 0, flat22: false };
      current.reimbursement = roundMoney(current.reimbursement + reimbTotal);
      extras.set(empId, current);
    }
    // Approved PTO / sick leave hours in [start, end] flow into hourly payroll at straight time (FLSA 29 CFR 778.218).
    const ptoByEmployee = await approvedPtoHoursForPeriod(companyId, start, end);
    for (const employee of included) {
      const ptoHours = ptoByEmployee.get(employee.id) ?? 0;
      if (ptoHours > 0 && Number(employee.payRate) > 0) {
        const ptoPay = roundMoney(ptoHours * Number(employee.payRate));
        const current = extras.get(employee.id) ?? { bonus: 0, commission: 0, reimbursement: 0, flat22: false };
        current.bonus = roundMoney(current.bonus + ptoPay);
        extras.set(employee.id, current);
      }
    }
  } catch {
    // New tables may be absent on older local databases until migrations run.
  }
  const stubs = buildPayStubs(included, payableRows, weekTimesheets, alreadyPaid, end, {
    companyTaxState: company.tax_state,
    ytdSocialSecurityWages,
    ytdMedicareWages,
    overtime: {
      weeklyHours: timekeeping.overtimeWeeklyHours,
      dailyHours: timekeeping.overtimeDailyHours ?? profile.dailyOtHours,
      dailyDoubleHours: profile.dailyDtHours,
      seventhDayOt: profile.seventhDayOt,
      multiplier: timekeeping.overtimeMultiplier,
    },
    deductions,
    garnishments,
    extras,
    ytdRetirement,
    companyLocality: (company as { locality?: string }).locality ?? "",
    payDate: effectivePayDate,
  });
  return { employees: included, exceptions, stubs, alreadyPaid, timesheets: unpaidRows };
}

async function payrollWarnings(
  companyId: number,
  stubs: PayStub[],
  timesheets: { employeeId: number; geofenceFlagged?: boolean }[],
  taxState: string,
): Promise<PayrollWarning[]> {
  const employees = await listEmployees(companyId);
  const byId = new Map(employees.map((employee) => [employee.id, employee]));
  const warnings: PayrollWarning[] = [];
  if (!taxState.trim()) {
    warnings.push({
      employeeId: 0,
      employeeName: "Company",
      kind: "tax_state",
      detail: "Tax state is not set, so state withholding is $0.",
      href: "/company",
    });
  }
  for (const stub of stubs) {
    const employee = byId.get(stub.employeeId);
    if (!employee) continue;
    if (!employee.bankAccountLast4) {
      warnings.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        kind: "direct_deposit",
        detail: "Direct deposit is missing.",
        href: `/directory/${employee.id}`,
      });
    }
    if (employee.workerType !== "1099" && !employee.w4FilingStatus) {
      warnings.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        kind: "w4",
        detail: "W-4 filing status is missing.",
        href: `/directory/${employee.id}`,
      });
    }
    const state = (employee.taxState || taxState || "").trim().toUpperCase();
    if (state && !/^[A-Z]{2}$/.test(state)) {
      warnings.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        kind: "unknown_state",
        detail: "Tax state is not a valid 2-letter code.",
        href: `/directory/${employee.id}`,
      });
    }
    if (stub.netPay < 0) {
      warnings.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        kind: "negative_net",
        detail: "Net pay is negative. Fix deductions or garnishments before running payroll.",
        href: "/payroll",
      });
    }
    if ((employee.payFrequency === "weekly" || employee.payFrequency === "biweekly") && stub.regularHours + stub.overtimeHours === 0 && (stub.grossPay ?? 0) > 0 && employee.workerType !== "1099") {
      warnings.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        kind: "zero_hours",
        detail: "This check has pay but zero hours. Confirm salaried or supplemental earnings.",
        href: "/payroll",
      });
    }
  }
  const flagged = new Set(timesheets.filter((row) => row.geofenceFlagged).map((row) => row.employeeId));
  for (const employeeId of flagged) {
    const employee = byId.get(employeeId);
    if (!employee) continue;
    warnings.push({
      employeeId,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      kind: "geofence",
      detail: "A punch in this period was flagged by the worksite geofence.",
      href: "/timesheets",
    });
  }
  return warnings;
}

async function sutaEstimateForPeriod(companyId: number, start: string, stubs: PayStub[], payDate?: string) {
  const year = (payDate ?? start).slice(0, 4);
  const [companyRows, employees, priorRows] = await Promise.all([
    sql<{ suta_rate: string | number | null; tax_state: string; suta_state: string }>(
      "select suta_rate, tax_state, suta_state from companies where id = $1",
      [companyId],
    ).catch(() => []),
    listEmployees(companyId),
    sql<{ employee_id: number; gross: string | number }>(
      "select s.employee_id, coalesce(sum(s.gross_pay), 0) as gross from pay_stubs s join pay_runs r on r.id = s.pay_run_id where r.company_id = $1 and r.period_end >= $2 and r.period_end < $3 group by s.employee_id",
      [companyId, year + "-01-01", start],
    ),
  ]);
  const before = new Map<number, number>();
  for (const employee of employees) {
    if (employee.priorYtdYear === Number(year) && (employee.priorYtdGross ?? 0) > 0) {
      before.set(employee.id, employee.priorYtdGross ?? 0);
    }
  }
  for (const row of priorRows) {
    before.set(row.employee_id, (before.get(row.employee_id) ?? 0) + Math.max(0, num(row.gross)));
  }
  const state = (companyRows[0]?.suta_state || companyRows[0]?.tax_state || "TX").toUpperCase();
  return estimateSuta(
    stubs.map((stub) => ({
      employeeId: stub.employeeId,
      workerType: stub.workerType,
      grossPay: stub.grossPay,
      ytdGrossBefore: before.get(stub.employeeId) ?? 0,
    })),
    companyRows[0]?.suta_rate == null ? null : normalizeSutaRate(companyRows[0]?.suta_rate),
    state,
    Number(year),
  );
}

export async function loadPayroll(companyId: number, start: string, end: string, frequency?: PayFrequency) {
  const company = await getCompanyProfile(companyId);
  const schedule = asPayFrequency(company.pay_schedule);
  const runs = await sql<RunRow>(
    `select id, period_start::text as period_start, period_end::text as period_end, pay_frequency, status,
            gross_total, net_total, processed_at::text as processed_at, paid_at::text as paid_at
     from pay_runs
     where company_id = $1
     order by period_start desc, id desc`,
    [companyId],
  );
  const matchingRuns = runs.filter(
    (item) => item.period_start.slice(0, 10) === start && item.period_end.slice(0, 10) === end,
  );
  const requested = frequency ?? schedule;
  const run =
    matchingRuns.find((item) => asPayFrequency(item.pay_frequency) === requested) ??
    (frequency == null ? matchingRuns[0] : undefined);

  const activeFrequency = run ? asPayFrequency(run.pay_frequency) : requested;

  let stubs: PayStub[];
  let exceptions: Awaited<ReturnType<typeof previewPayroll>>["exceptions"];
  let periodTimesheets: Array<{ employeeId: number; geofenceFlagged?: boolean }> = [];
  if (run) {
    const rows = await sql<StubRow>(
      `select s.employee_id, e.first_name || ' ' || e.last_name as employee_name, e.worker_type, e.role,
              d.name as department_name, s.regular_hours, s.overtime_hours, s.pay_rate,
              s.regular_pay, s.overtime_pay, s.tips, s.gross_pay, s.withholding, s.net_pay,
              e.withholding_rate, s.eligible_wages, s.retirement_rate, s.retirement_employee, s.retirement_employer,
              s.federal_withholding, s.state_withholding, s.social_security, s.medicare, s.additional_medicare, s.other_deductions,
              s.local_withholding, s.sdi_withholding, s.pfml_withholding, s.double_time_hours, s.double_time_pay,
              s.bonus_pay, s.commission_pay, s.reimbursement_pay, s.garnishment_total, s.meal_penalty_pay, s.tip_makeup_pay
       from pay_stubs s
       join employees e on e.id = s.employee_id
       join departments d on d.id = e.department_id
       where s.pay_run_id = $1 and e.company_id = $2
       order by e.last_name, e.first_name`,
      [run.id, companyId],
    );
    stubs = rows.map((row) => ({
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      workerType: row.worker_type === "1099" ? "1099" : "w2",
      role: row.role,
      departmentName: row.department_name,
      regularHours: num(row.regular_hours),
      overtimeHours: num(row.overtime_hours),
      payRate: num(row.pay_rate),
      regularPay: num(row.regular_pay),
      overtimePay: num(row.overtime_pay),
      tips: num(row.tips),
      grossPay: num(row.gross_pay),
      withholdingRate: num(row.withholding_rate),
      withholding: num(row.withholding),
      federalWithholding: num(row.federal_withholding ?? 0),
      stateWithholding: num(row.state_withholding ?? 0),
      socialSecurity: num(row.social_security ?? 0),
      medicare: num(row.medicare ?? 0),
      additionalMedicare: num(row.additional_medicare ?? 0),
      eligibleWages: num(row.eligible_wages),
      retirementRate: num(row.retirement_rate),
      retirementEmployee: num(row.retirement_employee),
      retirementEmployer: num(row.retirement_employer),
      otherDeductions: num(row.other_deductions ?? 0),
      localWithholding: num(row.local_withholding ?? 0),
      sdiWithholding: num(row.sdi_withholding ?? 0),
      pfmlWithholding: num(row.pfml_withholding ?? 0),
      doubleTimeHours: num(row.double_time_hours ?? 0),
      doubleTimePay: num(row.double_time_pay ?? 0),
      bonusPay: num(row.bonus_pay ?? 0),
      commissionPay: num(row.commission_pay ?? 0),
      reimbursementPay: num(row.reimbursement_pay ?? 0),
      garnishmentTotal: num(row.garnishment_total ?? 0),
      mealPenaltyPay: num(row.meal_penalty_pay ?? 0),
      tipMakeupPay: num(row.tip_makeup_pay ?? 0),
      netPay: num(row.net_pay),
    }));
    exceptions = [];
    periodTimesheets = await listTimesheets(companyId, start, end);
  } else {
    const preview = await previewPayroll(companyId, start, end, activeFrequency);
    stubs = preview.stubs;
    exceptions = preview.exceptions;
    periodTimesheets = preview.timesheets;
  }

  const employerTaxes = employerTaxTotals(stubs);
  const suta = await sutaEstimateForPeriod(companyId, start, stubs, paydayFor(end, activeFrequency));
  const warnings = await payrollWarnings(companyId, stubs, periodTimesheets, company.tax_state ?? "");
  const priorRows = await sql<{ gross_total: string | number }>(
    `select gross_total from pay_runs
     where company_id = $1 and status in ('processed', 'paid') and period_end < $2
     order by period_end desc limit 1`,
    [companyId, start],
  ).catch(() => []);
  const prior = priorRows[0] ? num(priorRows[0].gross_total) : 0;
  const currentGross = stubs.reduce((sum, stub) => sum + stub.grossPay, 0);
  if (prior > 0 && Math.abs(currentGross - prior) / prior > 0.25) {
    warnings.push({
      employeeId: 0,
      employeeName: "Company",
      kind: "variance",
      detail: `Gross pay moved more than 25% versus the prior period (${roundMoney(prior)} → ${roundMoney(currentGross)}).`,
      href: "/payroll",
    });
  }
  return {
    start,
    end,
    frequency: activeFrequency,
    paySchedule: schedule,
    payday: paydayFor(end, activeFrequency, Number(company.payday_offset_days ?? 5)),
    timezone: company.timezone,
    payrollDisplayName: company.payroll_display_name || company.name,
    payrollFooter: company.payroll_footer,
    taxDisclosure:
      "Federal, state, Social Security (6.2%), and Medicare (1.45%) amounts are payroll withholding estimates. Blossom does not file or pay payroll taxes. Your business or your CPA files and pays them.",
    status: run?.status ?? "preview",
    runId: run?.id ?? null,
    canRun: !run && exceptions.length === 0 && stubs.length > 0 && end < businessToday(company.timezone) && activeFrequency === schedule && !stubs.some((stub) => stub.netPay < 0),
    canMarkPaid: run?.status === "processed",
    exceptions,
    warnings,
    stubs,
    totals: {
      employees: stubs.length,
      regularHours: roundMoney(stubs.reduce((sum, stub) => sum + stub.regularHours, 0)),
      overtimeHours: roundMoney(stubs.reduce((sum, stub) => sum + stub.overtimeHours, 0)),
      tips: roundMoney(stubs.reduce((sum, stub) => sum + stub.tips, 0)),
      grossTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.grossPay, 0)),
      withholdingTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.withholding, 0)),
      employeeTaxTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.withholding, 0)),
      employerTaxTotal: employerTaxes.total,
      employerSocialSecurity: employerTaxes.socialSecurity,
      employerMedicare: employerTaxes.medicare,
      companyMatchTotal: employerTaxes.match,
      otherDeductionsTotal: roundMoney(stubs.reduce((sum, stub) => sum + (stub.otherDeductions ?? 0), 0)),
      retirementEmployeeTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.retirementEmployee, 0)),
      retirementEmployerTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.retirementEmployer, 0)),
      netTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.netPay, 0)),
      cashNeeded: payrollCashNeeded(stubs),
    },
    suta,
    autoPayroll: await readAutoPayrollStatus(companyId),
    history: runs.map((item) => ({
      id: item.id,
      start: item.period_start.slice(0, 10),
      end: item.period_end.slice(0, 10),
      frequency: asPayFrequency(item.pay_frequency),
      status: item.status,
      grossTotal: num(item.gross_total),
      netTotal: num(item.net_total),
      paidAt: item.paid_at,
    })),
  };
}
