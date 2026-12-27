import { addDays } from "./dates";
import { sql } from "./db";
import { sickLeaveRuleFor } from "./sick-leave";
import { HttpError } from "./validate";

export function statutorySickLeaveNote(state: string): string {
  const rule = sickLeaveRuleFor(state);
  return rule ? `${rule.label}: accrue 1 hour per statutory hours-worked ratio, cap ${rule.annualCap || "none"} hours.` : "";
}

export type PtoPolicy = {
  annualHours: number;
  hoursPerDay: number;
};

export type PtoBalance = {
  employeeId: number;
  employeeName: string;
  balanceHours: number;
  annualHours: number;
};

function num(value: string | number | null | undefined, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function ptoHoursForRange(startsOn: string, endsOn: string, hoursPerDay: number): number {
  let days = 0;
  let cursor = startsOn;
  while (cursor <= endsOn) {
    days += 1;
    cursor = addDays(cursor, 1);
  }
  return Math.round(days * hoursPerDay * 100) / 100;
}

export async function getPtoPolicy(companyId: number): Promise<PtoPolicy> {
  await sql(
    `insert into company_pto_policies (company_id) values ($1)
     on conflict (company_id) do nothing`,
    [companyId],
  );
  const rows = await sql<{ annual_hours: string | number; hours_per_day: string | number }>(
    "select annual_hours, hours_per_day from company_pto_policies where company_id = $1",
    [companyId],
  );
  return {
    annualHours: num(rows[0]?.annual_hours, 80),
    hoursPerDay: num(rows[0]?.hours_per_day, 8),
  };
}

export async function savePtoPolicy(companyId: number, policy: PtoPolicy): Promise<PtoPolicy> {
  if (policy.annualHours < 0 || policy.annualHours > 400) throw new HttpError(400, "Annual PTO hours must be between 0 and 400.");
  if (policy.hoursPerDay <= 0 || policy.hoursPerDay > 24) throw new HttpError(400, "PTO hours per day must be between 0 and 24.");
  await sql(
    `insert into company_pto_policies (company_id, annual_hours, hours_per_day, updated_at)
     values ($1, $2, $3, now())
     on conflict (company_id) do update set annual_hours = excluded.annual_hours, hours_per_day = excluded.hours_per_day, updated_at = now()`,
    [companyId, policy.annualHours, policy.hoursPerDay],
  );
  return getPtoPolicy(companyId);
}

export async function ensurePtoBalance(companyId: number, employeeId: number): Promise<number> {
  const policy = await getPtoPolicy(companyId);
  await sql(
    `insert into employee_pto_balances (employee_id, company_id, balance_hours)
     values ($1, $2, $3)
     on conflict (employee_id) do nothing`,
    [employeeId, companyId, policy.annualHours],
  );
  const rows = await sql<{ balance_hours: string | number }>(
    "select balance_hours from employee_pto_balances where employee_id = $1 and company_id = $2",
    [employeeId, companyId],
  );
  return num(rows[0]?.balance_hours, policy.annualHours);
}

export async function listPtoBalances(companyId: number, employeeId: number | null): Promise<PtoBalance[]> {
  const policy = await getPtoPolicy(companyId);
  const employees = await sql<{ id: number; first_name: string; last_name: string }>(
    `select id, first_name, last_name from employees
     where company_id = $1 and status not in ('inactive', 'terminated') and ($2::int is null or id = $2)
     order by last_name, first_name`,
    [companyId, employeeId],
  );
  const balances: PtoBalance[] = [];
  for (const employee of employees) {
    balances.push({
      employeeId: employee.id,
      employeeName: `${employee.first_name} ${employee.last_name}`,
      balanceHours: await ensurePtoBalance(companyId, employee.id),
      annualHours: policy.annualHours,
    });
  }
  return balances;
}

export async function deductPtoOnApproval(companyId: number, requestId: number): Promise<void> {
  const request = (
    await sql<{ employee_id: number; starts_on: string; ends_on: string; hours: string | number }>(
      `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on, hours
       from pto_requests where id = $1 and company_id = $2`,
      [requestId, companyId],
    )
  )[0];
  if (!request) throw new HttpError(404, "That PTO request was not found.");
  const policy = await getPtoPolicy(companyId);
  const hours = num(request.hours) > 0 ? num(request.hours) : ptoHoursForRange(request.starts_on.slice(0, 10), request.ends_on.slice(0, 10), policy.hoursPerDay);
  const balance = await ensurePtoBalance(companyId, request.employee_id);
  if (hours > balance) {
    throw new HttpError(400, `This request needs ${hours} PTO hours, and the remaining balance is ${balance}.`);
  }
  await sql(
    `update employee_pto_balances
     set balance_hours = balance_hours - $1, updated_at = now()
     where employee_id = $2 and company_id = $3`,
    [hours, request.employee_id, companyId],
  );
  await sql("update pto_requests set hours = $1 where id = $2", [hours, requestId]);
}

/**
 * Returns approved PTO / sick leave hours per employee that fall within [periodStart, periodEnd],
 * ready to be wired automatically into payroll runs.
 */
export async function approvedPtoHoursForPeriod(
  companyId: number,
  periodStart: string,
  periodEnd: string,
): Promise<Map<number, number>> {
  const policy = await getPtoPolicy(companyId);
  const rows = await sql<{
    employee_id: number;
    starts_on: string;
    ends_on: string;
    hours: string | number;
  }>(
    `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on, hours
     from pto_requests
     where company_id = $1
       and status = 'approved'
       and starts_on <= $3::date
       and ends_on >= $2::date`,
    [companyId, periodStart, periodEnd],
  );
  const byEmployee = new Map<number, number>();
  for (const row of rows) {
    const reqStart = row.starts_on.slice(0, 10);
    const reqEnd = row.ends_on.slice(0, 10);
    const overlapStart = reqStart < periodStart ? periodStart : reqStart;
    const overlapEnd = reqEnd > periodEnd ? periodEnd : reqEnd;
    if (overlapEnd < overlapStart) continue;

    const totalRangeHours = ptoHoursForRange(reqStart, reqEnd, policy.hoursPerDay);
    const overlapRangeHours = ptoHoursForRange(overlapStart, overlapEnd, policy.hoursPerDay);
    const storedHours = num(row.hours);
    const prorated =
      storedHours > 0 && totalRangeHours > 0
        ? Math.round(storedHours * (overlapRangeHours / totalRangeHours) * 100) / 100
        : overlapRangeHours;

    byEmployee.set(
      row.employee_id,
      Math.round(((byEmployee.get(row.employee_id) ?? 0) + prorated) * 100) / 100,
    );
  }
  return byEmployee;
}
