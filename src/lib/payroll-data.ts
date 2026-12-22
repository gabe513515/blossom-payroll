import { addDays, businessToday, startOfWeek } from "./dates";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import { assertPayWindow, buildPayStubs, paidKey, paydayFor, payrollExceptions } from "./payroll";
import { getCompanyProfile, listEmployees, listTimesheets } from "./queries";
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
};

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

export async function listPaidDates(companyId: number): Promise<Set<string>> {
  const rows = await sql<{ employee_id: number; period_start: string; period_end: string }>(
    `select s.employee_id, r.period_start::text as period_start, r.period_end::text as period_end
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1`,
    [companyId],
  );
  const paid = new Set<string>();
  for (const row of rows) {
    const start = row.period_start.slice(0, 10);
    const end = row.period_end.slice(0, 10);
    // Pay windows are at most 14 days, so expanding each covered date stays small.
    let cursor = start;
    while (cursor <= end) {
      paid.add(paidKey(row.employee_id, cursor));
      cursor = addDays(cursor, 1);
    }
  }
  return paid;
}

export async function previewPayroll(companyId: number, start: string, end: string, frequency: PayFrequency) {
  assertPayWindow(start, end, frequency);
  const year = end.slice(0, 4);
  const [employees, timesheets, weekTimesheets, alreadyPaid, company, ytdRows] = await Promise.all([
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
         and r.period_end >= $2
         and r.period_end < $3
       group by s.employee_id`,
      [companyId, `${year}-01-01`, `${Number(year) + 1}-01-01`],
    ),
  ]);
  const ytdSocialSecurityWages = new Map<number, number>();
  for (const row of ytdRows) ytdSocialSecurityWages.set(row.employee_id, num(row.wages));
  const included = employees.filter((employee) => employee.status !== "inactive");
  const includedIds = new Set(included.map((employee) => employee.id));
  const periodRows = timesheets.filter((row) => includedIds.has(row.employeeId));
  const unpaidRows = periodRows.filter((row) => !alreadyPaid.has(paidKey(row.employeeId, row.workDate)));
  const exceptions = payrollExceptions(unpaidRows);
  const stubs = buildPayStubs(included, unpaidRows, weekTimesheets, alreadyPaid, end, {
    companyTaxState: company.tax_state,
    ytdSocialSecurityWages,
  });
  return { employees: included, exceptions, stubs, alreadyPaid };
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
  if (run) {
    const rows = await sql<StubRow>(
      `select s.employee_id, e.first_name || ' ' || e.last_name as employee_name, e.role,
              d.name as department_name, s.regular_hours, s.overtime_hours, s.pay_rate,
              s.regular_pay, s.overtime_pay, s.tips, s.gross_pay, s.withholding, s.net_pay,
              e.withholding_rate, s.eligible_wages, s.retirement_rate, s.retirement_employee, s.retirement_employer,
              s.federal_withholding, s.state_withholding, s.social_security, s.medicare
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
      eligibleWages: num(row.eligible_wages),
      retirementRate: num(row.retirement_rate),
      retirementEmployee: num(row.retirement_employee),
      retirementEmployer: num(row.retirement_employer),
      netPay: num(row.net_pay),
    }));
    exceptions = [];
  } else {
    const preview = await previewPayroll(companyId, start, end, activeFrequency);
    stubs = preview.stubs;
    exceptions = preview.exceptions;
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
      "Federal, state, Social Security (6.2%), and Medicare (1.45%) amounts are payroll withholding estimates. External tax filing and remittance stay separate unless a filing integration is connected.",
    status: run?.status ?? "preview",
    canRun: !run && exceptions.length === 0 && stubs.length > 0 && end < businessToday(company.timezone) && activeFrequency === schedule,
    canMarkPaid: run?.status === "processed",
    exceptions,
    stubs,
    totals: {
      employees: stubs.length,
      regularHours: roundMoney(stubs.reduce((sum, stub) => sum + stub.regularHours, 0)),
      overtimeHours: roundMoney(stubs.reduce((sum, stub) => sum + stub.overtimeHours, 0)),
      tips: roundMoney(stubs.reduce((sum, stub) => sum + stub.tips, 0)),
      grossTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.grossPay, 0)),
      withholdingTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.withholding, 0)),
      retirementEmployeeTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.retirementEmployee, 0)),
      retirementEmployerTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.retirementEmployer, 0)),
      netTotal: roundMoney(stubs.reduce((sum, stub) => sum + stub.netPay, 0)),
    },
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
