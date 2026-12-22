import { paidHours } from "./dates";
import { sql } from "./db";
import { roundHours, roundMoney } from "./labor";
import type { Department, Employee, Policy, Shift, Timesheet } from "./types";
import { ensureCompanyRoles } from "./roles";

type DepartmentRow = {
  id: number;
  name: string;
  color: string;
  sort_order: number;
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
  bank_routing: string;
  bank_account: string;
  bank_account_type: string;
};

type ShiftRow = {
  id: number;
  employee_id: number;
  department_id: number;
  shift_date: string;
  start_time: string;
  end_time: string;
  notes: string;
  employee_name: string;
  role: string;
  department_name: string;
  department_color: string;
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
  clock_out: string;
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
  return { id: row.id, name: row.name, color: row.color, sortOrder: row.sort_order };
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
    payFrequency: row.pay_frequency === "weekly" ? "weekly" : "biweekly",
    accessLevel: row.access_level === "manager" ? "manager" : "staff",
    appRole: row.app_role === "manager" ? "manager" : "employee",
    phone: row.phone,
    email: row.email,
    hireDate: String(row.hire_date).slice(0, 10),
    status: row.status,
    bankAccountLast4: row.bank_account ? row.bank_account.slice(-4) : "",
  };
}

export function withBankDetails(employee: Employee, row: { bank_routing: string; bank_account: string; bank_account_type: string }): Employee {
  return {
    ...employee,
    bankRouting: row.bank_routing,
    bankAccount: row.bank_account,
    bankAccountType: row.bank_account_type === "savings" ? "savings" : "checking",
  };
}

export function mapShift(row: ShiftRow): Shift {
  return {
    id: row.id,
    employeeId: row.employee_id,
    departmentId: row.department_id,
    date: String(row.shift_date).slice(0, 10),
    startTime: clock(String(row.start_time)),
    endTime: clock(String(row.end_time)),
    notes: row.notes,
    employeeName: row.employee_name,
    role: row.role,
    departmentName: row.department_name,
    departmentColor: row.department_color,
  };
}

export function mapTimesheet(row: TimesheetRow): Timesheet {
  const clockIn = clock(String(row.clock_in));
  const clockOut = clock(String(row.clock_out));
  const hours = paidHours(clockIn, clockOut, Number(row.break_minutes));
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
    breakMinutes: Number(row.break_minutes),
    paidHours: roundHours(hours),
    laborCost: roundMoney(hours * payRate),
    tips: num(row.tips ?? 0),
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
         e.pay_rate, e.withholding_rate, e.retirement_rate, e.pay_frequency, e.access_level, e.app_role, e.phone, e.email, e.hire_date::text as hire_date, e.status,
         e.bank_routing, e.bank_account, e.bank_account_type
  from employees e
  join departments d on d.id = e.department_id
`;

const shiftSelect = `
  select s.id, s.employee_id, s.department_id, s.shift_date::text as shift_date,
         s.start_time::text as start_time, s.end_time::text as end_time, s.notes,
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
         t.break_minutes, t.tips, t.status, t.manager_note, t.shift_id
  from timesheets t
  join employees e on e.id = t.employee_id
  join departments d on d.id = e.department_id
`;

export async function listDepartments(companyId: number): Promise<Department[]> {
  const rows = await sql<DepartmentRow>(
    "select id, name, color, sort_order from departments where company_id = $1 order by sort_order",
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
): Promise<{ id: number; name: string; industry: string; pay_schedule: string }> {
  const rows = await sql<{ id: number; name: string; industry: string; pay_schedule: string }>(
    "select id, name, industry, pay_schedule from companies where id = $1",
    [companyId],
  );
  if (!rows[0]) throw new Error("Company was not found.");
  return rows[0];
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
