import { addDays, businessToday, lastClosedPayPeriod } from "./dates";
import { sql } from "./db";
import { asPayFrequency } from "./pay-schedule";
import { previewPayroll } from "./payroll-data";
import { markPayrollPaid, runPayrollForCompany } from "./payroll-run";
import { getCompanyProfile, listEmployees } from "./queries";
import type { PayFrequency } from "./types";

export type AutoPayrollStatus = {
  enabled: boolean;
  runDay: number;
  nextRunOn: string | null;
  pausedReason: string;
  lastCheckAt: string | null;
  paySchedule: PayFrequency;
};

function runDayValue(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(6, Math.max(0, Math.round(parsed)));
}

export async function readAutoPayrollStatus(companyId: number): Promise<AutoPayrollStatus> {
  const company = await getCompanyProfile(companyId);
  const rows = await sql<{
    auto_payroll_enabled: boolean | number | null;
    auto_payroll_run_day: number | string | null;
    last_auto_payroll_check_at: string | null;
    auto_payroll_paused_reason: string | null;
    auto_payroll_next_run_on: string | null;
  }>(
    `select auto_payroll_enabled, auto_payroll_run_day, last_auto_payroll_check_at::text as last_auto_payroll_check_at,
            auto_payroll_paused_reason, auto_payroll_next_run_on::text as auto_payroll_next_run_on
     from companies where id = $1`,
    [companyId],
  );
  const row = rows[0];
  const schedule = asPayFrequency(company.pay_schedule);
  const today = businessToday(company.timezone);
  const closed = lastClosedPayPeriod(today, schedule);
  const runDay = runDayValue(row?.auto_payroll_run_day);
  const nextRunOn = row?.auto_payroll_next_run_on?.slice(0, 10) || addDays(closed.end, runDay);
  return {
    enabled: row?.auto_payroll_enabled === true || row?.auto_payroll_enabled === 1,
    runDay,
    nextRunOn,
    pausedReason: (row?.auto_payroll_paused_reason ?? "").trim(),
    lastCheckAt: row?.last_auto_payroll_check_at ?? null,
    paySchedule: schedule,
  };
}

export async function saveAutoPayrollSettings(
  companyId: number,
  input: { enabled?: boolean; runDay?: number; paySchedule?: PayFrequency },
): Promise<AutoPayrollStatus> {
  const current = await readAutoPayrollStatus(companyId);
  const enabled = input.enabled ?? current.enabled;
  const runDay = input.runDay == null ? current.runDay : runDayValue(input.runDay);
  if (input.paySchedule) {
    await sql("update companies set pay_schedule = $1 where id = $2", [input.paySchedule, companyId]);
    await sql("update employees set pay_frequency = $1, updated_at = now() where company_id = $2", [
      input.paySchedule,
      companyId,
    ]);
  }
  await sql(
    `update companies
     set auto_payroll_enabled = $1, auto_payroll_run_day = $2
     where id = $3`,
    [enabled, runDay, companyId],
  );
  if (!enabled) {
    await sql("update companies set auto_payroll_paused_reason = '' where id = $1", [companyId]);
  }
  return readAutoPayrollStatus(companyId);
}

export async function complianceBlockers(companyId: number, start: string, end: string, frequency: PayFrequency) {
  const preview = await previewPayroll(companyId, start, end, frequency);
  const employees = await listEmployees(companyId);
  const byId = new Map(employees.map((employee) => [employee.id, employee]));
  const blockers: Array<{ employeeId: number; employeeName: string; detail: string }> = [];
  for (const exception of preview.exceptions) {
    blockers.push({
      employeeId: 0,
      employeeName: exception.employeeName,
      detail: exception.reason,
    });
  }
  for (const stub of preview.stubs) {
    const employee = byId.get(stub.employeeId);
    if (!employee) continue;
    if (!employee.w4FilingStatus) {
      blockers.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        detail: "W-4 filing status is missing.",
      });
    }
    if (employee.i9Status !== "verified") {
      blockers.push({
        employeeId: employee.id,
        employeeName: stub.employeeName,
        detail: "Form I-9 is not verified.",
      });
    }
  }
  return { preview, blockers };
}

export async function maybeRunAutomaticPayroll(companyId: number, actor?: { sub: string; email: string }) {
  const company = await getCompanyProfile(companyId);
  const status = await readAutoPayrollStatus(companyId);
  const today = businessToday(company.timezone);
  const closed = lastClosedPayPeriod(today, status.paySchedule);
  const dueOn = addDays(closed.end, status.runDay);
  await sql(
    `update companies
     set last_auto_payroll_check_at = now(), auto_payroll_next_run_on = $1
     where id = $2`,
    [dueOn, companyId],
  );
  if (!status.enabled) {
    return { ran: false, paused: false, reason: "", status: await readAutoPayrollStatus(companyId) };
  }
  if (today < dueOn) {
    return { ran: false, paused: false, reason: "", status: await readAutoPayrollStatus(companyId) };
  }
  const existing = await sql<{ id: number; status: string }>(
    "select id, status from pay_runs where company_id = $1 and period_start = $2 and period_end = $3 and pay_frequency = $4",
    [companyId, closed.start, closed.end, status.paySchedule],
  );
  if (existing[0]?.status === "paid") {
    await sql("update companies set auto_payroll_paused_reason = '' where id = $1", [companyId]);
    return { ran: false, paused: false, reason: "", status: await readAutoPayrollStatus(companyId) };
  }

  const { preview, blockers } = await complianceBlockers(companyId, closed.start, closed.end, status.paySchedule);
  if (blockers.length > 0 || preview.stubs.length === 0) {
    const reason =
      blockers.length > 0
        ? `Automatic payroll paused: ${blockers
            .slice(0, 4)
            .map((item) => `${item.employeeName}: ${item.detail}`)
            .join(" ")}`
        : "Automatic payroll paused: there are no approved hours in the closed pay period.";
    await sql("update companies set auto_payroll_paused_reason = $1 where id = $2", [reason, companyId]);
    return { ran: false, paused: true, reason, status: await readAutoPayrollStatus(companyId) };
  }

  const actorSub = actor?.sub ?? "system:auto-payroll";
  const actorEmail = actor?.email ?? "auto-payroll@blossom.local";
  if (!existing[0]) {
    await runPayrollForCompany({
      companyId,
      start: closed.start,
      end: closed.end,
      frequency: status.paySchedule,
      actorSub,
      actorEmail,
      source: "automatic",
    });
  }
  await markPayrollPaid({
    companyId,
    start: closed.start,
    end: closed.end,
    actorSub,
    actorEmail,
    source: "automatic",
  });
  await sql("update companies set auto_payroll_paused_reason = '' where id = $1", [companyId]);
  return { ran: true, paused: false, reason: "", status: await readAutoPayrollStatus(companyId) };
}

export async function runAutomaticPayrollForAllCompanies() {
  const companies = await sql<{ id: number }>(
    "select id from companies where deleted_at is null and auto_payroll_enabled = true",
  );
  const results = [];
  for (const company of companies) {
    results.push({ companyId: company.id, ...(await maybeRunAutomaticPayroll(company.id)) });
  }
  return results;
}
