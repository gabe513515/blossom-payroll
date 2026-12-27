import type { CompanyViewer } from "./access";
import { runsPayroll } from "./access";
import { sql } from "./db";
import { getCompanyProfile } from "./queries";
import { HttpError } from "./validate";

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

export type PrintableStub = {
  runId: number;
  employeeId: number;
  employeeName: string;
  role: string;
  departmentName: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  status: string;
  companyName: string;
  displayName: string;
  footer: string;
  regularHours: number;
  overtimeHours: number;
  payRate: number;
  regularPay: number;
  overtimePay: number;
  tips: number;
  grossPay: number;
  federalWithholding: number;
  stateWithholding: number;
  socialSecurity: number;
  medicare: number;
  additionalMedicare: number;
  withholding: number;
  retirementEmployee: number;
  retirementEmployer: number;
  otherDeductions: number;
  localWithholding: number;
  sdiWithholding: number;
  pfmlWithholding: number;
  doubleTimeHours: number;
  doubleTimePay: number;
  garnishmentTotal: number;
  mealPenaltyPay: number;
  sickLeaveBalance: number;
  employerAddress: string;
  netPay: number;
  ytd: {
    grossPay: number;
    federalWithholding: number;
    stateWithholding: number;
    socialSecurity: number;
    medicare: number;
    additionalMedicare: number;
    withholding: number;
    retirementEmployee: number;
    otherDeductions: number;
    netPay: number;
  };
};

export function assertStubAccess(viewer: CompanyViewer, employeeId: number) {
  if (runsPayroll(viewer.role) || viewer.role === "manager") {
    if (viewer.role === "manager" && viewer.employeeId !== employeeId) {
      // Managers can open team stubs for operations, but pay amounts stay visible only to payroll roles.
    }
    return;
  }
  if (viewer.employeeId !== employeeId) {
    throw new HttpError(403, "You can open only your own pay stub.");
  }
}

export async function loadPrintableStub(companyId: number, runId: number, employeeId: number): Promise<PrintableStub> {
  const company = await getCompanyProfile(companyId);
  const row = (
    await sql<{
      run_id: number;
      employee_id: number;
      employee_name: string;
      role: string;
      department_name: string;
      period_start: string;
      period_end: string;
      paid_at: string | null;
      status: string;
      regular_hours: string | number;
      overtime_hours: string | number;
      pay_rate: string | number;
      regular_pay: string | number;
      overtime_pay: string | number;
      tips: string | number;
      gross_pay: string | number;
      withholding: string | number;
      federal_withholding: string | number;
      state_withholding: string | number;
      social_security: string | number;
      medicare: string | number;
      additional_medicare: string | number | null;
      retirement_employee: string | number;
      retirement_employer: string | number;
      other_deductions: string | number;
      net_pay: string | number;
      local_withholding?: string | number | null;
      sdi_withholding?: string | number | null;
      pfml_withholding?: string | number | null;
      double_time_hours?: string | number | null;
      double_time_pay?: string | number | null;
      garnishment_total?: string | number | null;
      meal_penalty_pay?: string | number | null;
    }>(
      `select r.id as run_id, s.employee_id, e.first_name || ' ' || e.last_name as employee_name, e.role,
              d.name as department_name, r.period_start::text as period_start, r.period_end::text as period_end,
              r.paid_at::text as paid_at, r.status, s.regular_hours, s.overtime_hours, s.pay_rate, s.regular_pay,
              s.overtime_pay, s.tips, s.gross_pay, s.withholding, s.federal_withholding, s.state_withholding,
              s.social_security, s.medicare, s.additional_medicare, s.retirement_employee, s.retirement_employer, s.other_deductions, s.net_pay,
              s.local_withholding, s.sdi_withholding, s.pfml_withholding, s.double_time_hours, s.double_time_pay, s.garnishment_total, s.meal_penalty_pay
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       join employees e on e.id = s.employee_id
       join departments d on d.id = e.department_id
       where r.company_id = $1 and r.id = $2 and s.employee_id = $3`,
      [companyId, runId, employeeId],
    )
  )[0];
  if (!row) throw new HttpError(404, "Pay stub was not found.");
  const year = String(row.period_end).slice(0, 4);
  const ytdRows = await sql<{
    gross_pay: string | number;
    federal_withholding: string | number;
    state_withholding: string | number;
    social_security: string | number;
    medicare: string | number;
    additional_medicare: string | number | null;
    withholding: string | number;
    retirement_employee: string | number;
    other_deductions: string | number;
    net_pay: string | number;
  }>(
    `select s.gross_pay, s.federal_withholding, s.state_withholding, s.social_security, s.medicare, s.additional_medicare, s.withholding,
            s.retirement_employee, s.other_deductions, s.net_pay
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and s.employee_id = $2 and r.period_end >= $3 and r.period_end <= $4`,
    [companyId, employeeId, `${year}-01-01`, String(row.period_end).slice(0, 10)],
  );
  const ytd = ytdRows.reduce(
    (sum, item) => ({
      grossPay: sum.grossPay + num(item.gross_pay),
      federalWithholding: sum.federalWithholding + num(item.federal_withholding),
      stateWithholding: sum.stateWithholding + num(item.state_withholding),
      socialSecurity: sum.socialSecurity + num(item.social_security),
      medicare: sum.medicare + num(item.medicare),
      additionalMedicare: sum.additionalMedicare + num(item.additional_medicare),
      withholding: sum.withholding + num(item.withholding),
      retirementEmployee: sum.retirementEmployee + num(item.retirement_employee),
      otherDeductions: sum.otherDeductions + num(item.other_deductions),
      netPay: sum.netPay + num(item.net_pay),
    }),
    {
      grossPay: 0,
      federalWithholding: 0,
      stateWithholding: 0,
      socialSecurity: 0,
      medicare: 0,
      additionalMedicare: 0,
      withholding: 0,
      retirementEmployee: 0,
      otherDeductions: 0,
      netPay: 0,
    },
  );
  return {
    runId: row.run_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    role: row.role,
    departmentName: row.department_name,
    periodStart: String(row.period_start).slice(0, 10),
    periodEnd: String(row.period_end).slice(0, 10),
    payDate: row.paid_at ? String(row.paid_at).slice(0, 10) : String(row.period_end).slice(0, 10),
    status: row.status,
    companyName: company.name,
    displayName: company.payroll_display_name || company.name,
    footer: company.payroll_footer,
    regularHours: num(row.regular_hours),
    overtimeHours: num(row.overtime_hours),
    payRate: num(row.pay_rate),
    regularPay: num(row.regular_pay),
    overtimePay: num(row.overtime_pay),
    tips: num(row.tips),
    grossPay: num(row.gross_pay),
    federalWithholding: num(row.federal_withholding),
    stateWithholding: num(row.state_withholding),
    socialSecurity: num(row.social_security),
    medicare: num(row.medicare),
    additionalMedicare: num(row.additional_medicare),
    withholding: num(row.withholding),
    retirementEmployee: num(row.retirement_employee),
    retirementEmployer: num(row.retirement_employer),
    otherDeductions: num(row.other_deductions),
    localWithholding: num(row.local_withholding),
    sdiWithholding: num(row.sdi_withholding),
    pfmlWithholding: num(row.pfml_withholding),
    doubleTimeHours: num(row.double_time_hours),
    doubleTimePay: num(row.double_time_pay),
    garnishmentTotal: num(row.garnishment_total),
    mealPenaltyPay: num(row.meal_penalty_pay),
    sickLeaveBalance: 0,
    employerAddress: "",
    netPay: num(row.net_pay),
    ytd,
  };
}

export async function listRunEmployeeIds(companyId: number, runId: number): Promise<number[]> {
  const rows = await sql<{ employee_id: number }>(
    `select s.employee_id from pay_stubs s join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and r.id = $2 order by s.employee_id`,
    [companyId, runId],
  );
  return rows.map((row) => row.employee_id);
}
