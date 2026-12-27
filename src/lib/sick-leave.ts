import { sql } from "./db";
import { roundHours } from "./labor";

export type SickLeaveRule = {
  hoursPerHoursWorked: number;
  annualCap: number;
  carryoverCap: number;
  label: string;
};

const RULES: Record<string, SickLeaveRule> = {
  CA: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 80, label: "California paid sick leave" },
  NY: { hoursPerHoursWorked: 1 / 30, annualCap: 56, carryoverCap: 56, label: "New York paid sick leave" },
  WA: { hoursPerHoursWorked: 1 / 40, annualCap: 0, carryoverCap: 40, label: "Washington paid sick leave" },
  MA: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "Massachusetts earned sick time" },
  OR: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "Oregon sick time" },
  CO: { hoursPerHoursWorked: 1 / 30, annualCap: 48, carryoverCap: 48, label: "Colorado HFWA sick leave" },
  AZ: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "Arizona earned paid sick time" },
  NJ: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "New Jersey earned sick leave" },
  CT: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "Connecticut paid sick leave" },
  MD: { hoursPerHoursWorked: 1 / 30, annualCap: 40, carryoverCap: 40, label: "Maryland sick and safe leave" },
  MI: { hoursPerHoursWorked: 1 / 35, annualCap: 40, carryoverCap: 40, label: "Michigan paid medical leave" },
  VT: { hoursPerHoursWorked: 1 / 52, annualCap: 40, carryoverCap: 40, label: "Vermont earned sick time" },
  RI: { hoursPerHoursWorked: 1 / 35, annualCap: 40, carryoverCap: 40, label: "Rhode Island sick and safe leave" },
  NM: { hoursPerHoursWorked: 1 / 30, annualCap: 64, carryoverCap: 64, label: "New Mexico Healthy Workplaces" },
  MN: { hoursPerHoursWorked: 1 / 30, annualCap: 48, carryoverCap: 80, label: "Minnesota earned sick and safe time" },
  IL: { hoursPerHoursWorked: 1 / 40, annualCap: 40, carryoverCap: 40, label: "Illinois paid leave" },
  NYC: { hoursPerHoursWorked: 1 / 30, annualCap: 56, carryoverCap: 56, label: "NYC ESSTA" },
};

export function sickLeaveRuleFor(state: string, locality = ""): SickLeaveRule | null {
  if (locality.trim().toLowerCase() === "nyc") return RULES.NYC;
  return RULES[state.trim().toUpperCase()] ?? null;
}

export function accrueSickLeave(hoursWorked: number, currentAccrued: number, rule: SickLeaveRule): number {
  const next = currentAccrued + hoursWorked * rule.hoursPerHoursWorked;
  if (rule.annualCap > 0) return roundHours(Math.min(rule.annualCap, next));
  return roundHours(next);
}

export async function accrueCompanySickLeave(companyId: number, employeeId: number, hoursWorked: number, state: string, year: number): Promise<number> {
  const rule = sickLeaveRuleFor(state);
  if (!rule) return 0;
  const rows = await sql<{ accrued_hours: string | number; year: number }>(
    "select accrued_hours, year from sick_leave_balances where employee_id = $1",
    [employeeId],
  );
  const current = rows[0] && Number(rows[0].year) === year ? Number(rows[0].accrued_hours) : 0;
  const accrued = accrueSickLeave(hoursWorked, current, rule);
  await sql(
    `insert into sick_leave_balances (employee_id, company_id, accrued_hours, used_hours, year, updated_at)
     values ($1, $2, $3, 0, $4, now())
     on conflict (employee_id) do update set accrued_hours = excluded.accrued_hours, year = excluded.year, updated_at = now()`,
    [employeeId, companyId, accrued, year],
  );
  return accrued;
}
