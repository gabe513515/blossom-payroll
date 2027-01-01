import { decryptSecret, last4 } from "./crypto-secret";
import { isOvernight, paidHours } from "./dates";
import { sql } from "./db";
import { roundHours, roundMoney } from "./labor";
import type { Department, Employee, Policy, Shift, Timesheet } from "./types";
import { ensureCompanyRoles } from "./roles";
import { asPayFrequency } from "./pay-schedule";

type DepartmentRow = {
  id: number;
  name: string;
  color: string;
  sort_order: number;
  cost_center_code?: string | null;
  description?: string | null;
};

type EmployeeRow = {
  id: number;
  first_name: string;
  last_name: string;
  role: string;
  role_id: number | null;
  department_id: number;
  department_name: string;
  department_color: string;
  pay_rate: string | number;
  withholding_rate: string | number;
  retirement_rate: string | number;
  pay_frequency: Employee["payFrequency"];
  access_level: Employee["accessLevel"];
  app_role: string;
  phone: string;
  email: string;
  hire_date: string;
  status: Employee["status"];
  terminated_at?: string | null;
  termination_type?: string | null;
  termination_reason?: string | null;
  include_in_final_pay?: boolean | number | null;
  rehired_at?: string | null;
  worker_type?: string | null;
  prior_ytd_year?: number | string | null;
  prior_ytd_gross?: string | number | null;
  prior_ytd_ss_wages?: string | number | null;
  prior_ytd_futa_wages?: string | number | null;
  prior_ytd_fed_withholding?: string | number | null;
  prior_ytd_state_withholding?: string | number | null;
  bank_routing: string;
  bank_account: string;
  bank_account_type: string;
  bank_last4: string;
  tax_state: string;
  locality?: string | null;
  tip_credit?: boolean | number | null;
  is_tipped?: boolean | number | null;
  tipped_wage?: string | number | null;
  cost_center_code?: string | null;
  worksite_name?: string | null;
  worksite_state_code?: string | null;
  worksite_minimum_wage?: string | number | null;
  federal_withholding_override: string | number | null;
  state_withholding_override: string | number | null;
  ss_withholding_override: string | number | null;
  medicare_withholding_override: string | number | null;
  permission_role_id: number | null;
  worksite_id: number | null;
  flat_withholding_override?: boolean | number | null;
  w4_filing_status?: string | null;
  w4_extra_withholding?: string | number | null;
  w4_multiple_jobs?: boolean | number | null;
  w4_dependents_amount?: string | number | null;
  w4_other_income?: string | number | null;
  w4_deductions?: string | number | null;
  w4_exempt?: boolean | number | null;
  i9_status?: string | null;
};

type ShiftRow = {
  id: number;
  employee_id: number;
  department_id: number;
  shift_date: string;
  start_time: string;
  end_time: string;
  overnight: boolean | number;
  worksite_id: number | null;
  notes: string;
  employee_name: string;
  role: string;
  department_name: string;
  department_color: string;
  shift_type?: string | null;
  status?: string | null;
};

type TimesheetRow = {
  id: number;
  employee_id: number;
  employee_name: string;
  role: string;
  department_name: string;
  pay_rate: string | number;
  work_date: string;
  clock_in: string;
  clock_out: string | null;
  overnight: boolean | number;
  missed_punch: boolean | number;
  correction_reason: string;
  geofence_flagged: boolean | number;
  break_minutes: number;
  tips: string | number;
  status: Timesheet["status"];
  manager_note: string;
  shift_id: number | null;
};

type PolicyRow = {
  id: number;
  title: string;
  category: string;
  summary: string;
  body: string;
  updated_at: string;
};

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

function clock(value: string): string {
  return value.slice(0, 5);
}

export function mapDepartment(row: DepartmentRow): Department {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    costCenterCode: row.cost_center_code ?? "",
    description: row.description ?? "",
  };
}

export function mapEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    roleId: row.role_id == null ? null : Number(row.role_id),
    departmentId: row.department_id,
    departmentName: row.department_name,
    departmentColor: row.department_color,
    payRate: num(row.pay_rate),
    withholdingRate: num(row.withholding_rate),
    retirementRate: num(row.retirement_rate ?? 0),
    payFrequency: asPayFrequency(row.pay_frequency),
    accessLevel: row.access_level === "manager" ? "manager" : "staff",
    appRole: row.app_role === "manager" ? "manager" : "employee",
    phone: row.phone,
    email: row.email,
    hireDate: String(row.hire_date).slice(0, 10),
    status: row.status,
    terminatedAt: row.terminated_at ? String(row.terminated_at).slice(0, 10) : null,
    terminationType: (row.termination_type === "voluntary" || row.termination_type === "involuntary" || row.termination_type === "other" ? row.termination_type : ""),
    terminationReason: row.termination_reason ?? "",
    includeInFinalPay: row.include_in_final_pay === true || row.include_in_final_pay === 1,
    rehiredAt: row.rehired_at ? String(row.rehired_at).slice(0, 10) : null,
    workerType: row.worker_type === "1099" ? "1099" : "w2",
    priorYtdYear: row.prior_ytd_year == null || row.prior_ytd_year === "" ? null : Number(row.prior_ytd_year),
    priorYtdGross: row.prior_ytd_gross == null ? 0 : num(row.prior_ytd_gross),
    priorYtdSsWages: row.prior_ytd_ss_wages == null ? 0 : num(row.prior_ytd_ss_wages),
    priorYtdFutaWages: row.prior_ytd_futa_wages == null ? 0 : num(row.prior_ytd_futa_wages),
    priorYtdFedWithholding: row.prior_ytd_fed_withholding == null ? 0 : num(row.prior_ytd_fed_withholding),
    priorYtdStateWithholding: row.prior_ytd_state_withholding == null ? 0 : num(row.prior_ytd_state_withholding),
    bankAccountLast4: row.bank_last4 || last4(row.bank_account) || "",
    taxState: row.tax_state ?? "",
    locality: row.locality ?? "",
    tipCredit: row.tip_credit === true || row.tip_credit === 1 || row.is_tipped === true || row.is_tipped === 1,
    isTipped: row.is_tipped === true || row.is_tipped === 1 || row.tip_credit === true || row.tip_credit === 1,
    tippedWage: row.tipped_wage == null || row.tipped_wage === "" ? null : num(row.tipped_wage),
    costCenterCode: row.cost_center_code ?? "",
    worksiteName: row.worksite_name ?? "",
    worksiteState: row.worksite_state_code ?? "",
    worksiteMinWage: row.worksite_minimum_wage == null || row.worksite_minimum_wage === "" ? null : num(row.worksite_minimum_wage),
    federalWithholdingOverride: row.federal_withholding_override == null ? null : num(row.federal_withholding_override),
    stateWithholdingOverride: row.state_withholding_override == null ? null : num(row.state_withholding_override),
    ssWithholdingOverride: row.ss_withholding_override == null ? null : num(row.ss_withholding_override),
    medicareWithholdingOverride: row.medicare_withholding_override == null ? null : num(row.medicare_withholding_override),
    permissionRoleId: row.permission_role_id,
    worksiteId: row.worksite_id,
    flatWithholdingOverride: row.flat_withholding_override === true || row.flat_withholding_override === 1,
    w4FilingStatus: row.w4_filing_status ?? "",
    w4ExtraWithholding: row.w4_extra_withholding == null ? 0 : num(row.w4_extra_withholding),
    w4MultipleJobs: row.w4_multiple_jobs === true || row.w4_multiple_jobs === 1,
    w4DependentsAmount: row.w4_dependents_amount == null ? 0 : num(row.w4_dependents_amount),
    w4OtherIncome: row.w4_other_income == null ? 0 : num(row.w4_other_income),
    w4Deductions: row.w4_deductions == null ? 0 : num(row.w4_deductions),
    w4Exempt: row.w4_exempt === true || row.w4_exempt === 1,
    i9Status: row.i9_status === "section_1_complete" || row.i9_status === "verified" ? row.i9_status : "not_started",
  };
}

export function withBankDetails(employee: Employee, row: { bank_routing: string; bank_account: string; bank_account_type: string }): Employee {
  const routing = decryptSecret(row.bank_routing);
  const account = decryptSecret(row.bank_account);
  return {
    ...employee,
    bankRouting: routing ? `••••${routing.slice(-4)}` : "",
    bankAccount: account ? `••••${account.slice(-4)}` : "",
    bankAccountType: row.bank_account_type === "savings" ? "savings" : "checking",
    bankAccountLast4: account.slice(-4) || employee.bankAccountLast4,
  };
}

export function decryptedBank(row: { bank_routing: string; bank_account: string }): { routing: string; account: string } {
  return { routing: decryptSecret(row.bank_routing), account: decryptSecret(row.bank_account) };
}

export function mapShift(row: ShiftRow): Shift {
  return {
    id: row.id,
    employeeId: row.employee_id,
    departmentId: row.department_id,
    date: String(row.shift_date).slice(0, 10),
    startTime: clock(String(row.start_time)),
    endTime: clock(String(row.end_time)),
    overnight: Boolean(row.overnight) || isOvernight(clock(String(row.start_time)), clock(String(row.end_time))),
    worksiteId: row.worksite_id,
    notes: row.notes,
    employeeName: row.employee_name,
    role: row.role,
    departmentName: row.department_name,
    departmentColor: row.department_color,
    shiftType: row.shift_type === "on_call" || row.shift_type === "open" ? row.shift_type : "standard",
    status: row.status === "absent" || row.status === "cancelled" ? row.status : "scheduled",
  };
}

export function mapTimesheet(row: TimesheetRow): Timesheet {
  const clockIn = clock(String(row.clock_in));
  const clockOut = row.clock_out ? clock(String(row.clock_out)) : "";
  const hours = clockOut ? paidHours(clockIn, clockOut, Number(row.break_minutes)) : 0;
  const payRate = num(row.pay_rate);
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    role: row.role,
    departmentName: row.department_name,
    payRate,
    workDate: String(row.work_date).slice(0, 10),
    clockIn,
    clockOut,
    overnight: Boolean(row.overnight) || (clockOut ? isOvernight(clockIn, clockOut) : false),
    missedPunch: Boolean(row.missed_punch) || !clockOut,
    correctionReason: row.correction_reason ?? "",
    geofenceFlagged: Boolean(row.geofence_flagged),
    breakMinutes: Number(row.break_minutes),
    paidHours: roundHours(hours),
    laborCost: roundMoney(hours * payRate),
    tips: num(row.tips ?? 0) || roundMoney(num((row as { cash_tips?: string | number }).cash_tips ?? 0) + num((row as { charged_tips?: string | number }).charged_tips ?? 0)),
    cashTips: num((row as { cash_tips?: string | number }).cash_tips ?? 0),
    chargedTips: num((row as { charged_tips?: string | number }).charged_tips ?? 0),
    worksiteId: (row as { worksite_id?: number | null }).worksite_id ?? null,
    departmentId: (row as { department_id?: number | null }).department_id ?? null,
    status: row.status,
    managerNote: row.manager_note,
    shiftId: row.shift_id,
  };
}

export function mapPolicy(row: PolicyRow): Policy {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    body: row.body,
    updatedAt: String(row.updated_at),
  };
}

const employeeSelect = `
  select e.id, e.first_name, e.last_name, e.role, e.role_id, e.department_id,
         d.name as department_name, d.color as department_color,
         e.pay_rate, e.withholding_rate, e.retirement_rate, e.pay_frequency, e.access_level, e.app_role, e.phone, e.email, e.hire_date::text as hire_date, e.status, e.terminated_at::text as terminated_at, e.termination_type, e.termination_reason, e.include_in_final_pay, e.rehired_at::text as rehired_at, e.worker_type, e.prior_ytd_year, e.prior_ytd_gross, e.prior_ytd_ss_wages, e.prior_ytd_futa_wages, e.prior_ytd_fed_withholding, e.prior_ytd_state_withholding,
         e.bank_routing, e.bank_account, e.bank_account_type, e.bank_last4, e.tax_state, e.locality, e.tip_credit, e.is_tipped, e.tipped_wage, e.cost_center_code,
         e.federal_withholding_override, e.state_withholding_override, e.ss_withholding_override, e.medicare_withholding_override,
         e.permission_role_id, e.worksite_id, e.flat_withholding_override,
         w.name as worksite_name, w.state_code as worksite_state_code, w.minimum_wage as worksite_minimum_wage,
         o.w4_filing_status, o.w4_extra_withholding, o.w4_multiple_jobs, o.w4_dependents_amount,
         o.w4_other_income, o.w4_deductions, o.w4_exempt, o.i9_status
  from employees e
  join departments d on d.id = e.department_id
  left join company_worksites w on w.id = e.worksite_id
  left join employee_onboarding o on o.employee_id = e.id
`;

const shiftSelect = `
  select s.id, s.employee_id, s.department_id, s.shift_date::text as shift_date,
         s.start_time::text as start_time, s.end_time::text as end_time, s.overnight, s.worksite_id, s.notes,
         s.shift_type, s.status,
         e.first_name || ' ' || e.last_name as employee_name, e.role,
         d.name as department_name, d.color as department_color
  from shifts s
  join employees e on e.id = s.employee_id
  join departments d on d.id = s.department_id
`;

const timesheetSelect = `
  select t.id, t.employee_id, e.first_name || ' ' || e.last_name as employee_name,
         e.role, d.name as department_name, e.pay_rate,
         t.work_date::text as work_date, t.clock_in::text as clock_in, t.clock_out::text as clock_out,
         t.overnight, t.missed_punch, t.correction_reason, t.geofence_flagged,
         t.break_minutes, t.tips, t.cash_tips, t.charged_tips, t.worksite_id, t.department_id, t.status, t.manager_note, t.shift_id
  from timesheets t
  join employees e on e.id = t.employee_id
  join departments d on d.id = e.department_id
`;

export async function listDepartments(companyId: number): Promise<Department[]> {
  const rows = await sql<DepartmentRow>(
    "select id, name, color, sort_order, cost_center_code, description from departments where company_id = $1 order by sort_order",
    [companyId],
  );
  return rows.map(mapDepartment);
}

export async function listEmployees(companyId: number): Promise<Employee[]> {
  await ensureCompanyRoles(companyId);
  const rows = await sql<EmployeeRow>(
    `${employeeSelect} where e.company_id = $1 order by d.sort_order, e.last_name, e.first_name`,
    [companyId],
  );
  return rows.map(mapEmployee);
}

export async function getEmployee(companyId: number, id: number): Promise<Employee | null> {
  await ensureCompanyRoles(companyId);
  const rows = await sql<EmployeeRow>(`${employeeSelect} where e.company_id = $1 and e.id = $2`, [companyId, id]);
  return rows[0] ? mapEmployee(rows[0]) : null;
}

export async function getCompanyProfile(
  companyId: number,
): Promise<{
  id: number;
  name: string;
  industry: string;
  pay_schedule: string;
  timezone: string;
  payday_offset_days: number;
  payroll_display_name: string;
  payroll_footer: string;
  tax_state: string;
  require_2fa_payroll: boolean;
  shift_swap_enabled: boolean;
  shift_swap_requires_manager: boolean;
}> {
  const rows = await sql<{
    id: number;
    name: string;
    industry: string;
    pay_schedule: string;
    timezone: string;
    payday_offset_days: number;
    payroll_display_name: string;
    payroll_footer: string;
    tax_state: string;
    require_2fa_payroll: boolean | number;
    shift_swap_enabled: boolean | number;
    shift_swap_requires_manager: boolean | number;
  }>(
    `select id, name, industry, pay_schedule, timezone, payday_offset_days, payroll_display_name, payroll_footer, tax_state, require_2fa_payroll,
            shift_swap_enabled, shift_swap_requires_manager
     from companies where id = $1 and deleted_at is null`,
    [companyId],
  );
  if (!rows[0]) throw new Error("Company was not found.");
  return {
    ...rows[0],
    require_2fa_payroll: Boolean(rows[0].require_2fa_payroll),
    shift_swap_enabled: Boolean(rows[0].shift_swap_enabled),
    shift_swap_requires_manager: rows[0].shift_swap_requires_manager == null ? true : Boolean(rows[0].shift_swap_requires_manager),
  };
}

export async function listShifts(companyId: number, start: string, end: string): Promise<Shift[]> {
  const rows = await sql<ShiftRow>(
    `${shiftSelect} where e.company_id = $1 and s.shift_date between $2 and $3 order by s.shift_date, s.start_time, e.last_name`,
    [companyId, start, end],
  );
  return rows.map(mapShift);
}

export async function getShift(companyId: number, id: number): Promise<Shift | null> {
  const rows = await sql<ShiftRow>(`${shiftSelect} where e.company_id = $1 and s.id = $2`, [companyId, id]);
  return rows[0] ? mapShift(rows[0]) : null;
}

export async function listTimesheets(companyId: number, start: string, end: string): Promise<Timesheet[]> {
  const rows = await sql<TimesheetRow>(
    `${timesheetSelect} where e.company_id = $1 and t.work_date between $2 and $3 order by t.work_date desc, e.last_name, t.clock_in`,
    [companyId, start, end],
  );
  return rows.map(mapTimesheet);
}

export async function getTimesheet(companyId: number, id: number): Promise<Timesheet | null> {
  const rows = await sql<TimesheetRow>(`${timesheetSelect} where e.company_id = $1 and t.id = $2`, [companyId, id]);
  return rows[0] ? mapTimesheet(rows[0]) : null;
}

export async function listPolicies(companyId: number): Promise<Policy[]> {
  const rows = await sql<PolicyRow>(
    `select id, title, category, summary, body, updated_at::text as updated_at
     from policies
     where company_id = $1
       and title <> 'Christmas Special'
       and category <> 'Promotions'
       and summary not ilike '%50% off%'
       and body not ilike '%50% off%'
     order by category, title`,
    [companyId],
  );
  return rows.map(mapPolicy);
}

export async function getPolicy(companyId: number, id: number): Promise<Policy | null> {
  const rows = await sql<PolicyRow>(
    `select id, title, category, summary, body, updated_at::text as updated_at
     from policies
     where company_id = $1 and id = $2
       and title <> 'Christmas Special'
       and category <> 'Promotions'
       and summary not ilike '%50% off%'
       and body not ilike '%50% off%'`,
    [companyId, id],
  );
  return rows[0] ? mapPolicy(rows[0]) : null;
}
