import { writeAudit } from "./audit";
import { assertBillingAllowsPayroll } from "./billing-guard";
import { businessToday, isIsoDate } from "./dates";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import { sendPaydayEmails } from "./payday-mail";
import { assertPayWindow } from "./payroll";
import { previewPayroll } from "./payroll-data";
import { getCompanyProfile } from "./queries";
import type { PayFrequency } from "./types";
import { HttpError } from "./validate";

export async function runPayrollForCompany(input: {
  companyId: number;
  start: string;
  end: string;
  frequency?: PayFrequency;
  actorSub: string;
  actorEmail: string;
  source?: "manual" | "automatic";
}): Promise<{ runId: number; grossTotal: number; netTotal: number }> {
  await assertBillingAllowsPayroll(input.companyId);
  const company = await getCompanyProfile(input.companyId);
  const schedule = asPayFrequency(company.pay_schedule);
  const frequency = input.frequency ?? schedule;
  if (frequency !== schedule) {
    throw new HttpError(400, "Payroll uses this company's weekly, biweekly, semimonthly, or monthly schedule.");
  }
  if (!isIsoDate(input.start) || input.end < input.start) throw new HttpError(400, "Pay period dates are invalid.");
  assertPayWindow(input.start, input.end, frequency);
  if (input.end >= businessToday(company.timezone)) {
    throw new HttpError(400, "Payroll can be run after the pay period closes.");
  }

  const existing = await sql<{ id: number }>(
    "select id from pay_runs where company_id = $1 and period_start = $2 and period_end = $3 and pay_frequency = $4 and status <> 'voided'",
    [input.companyId, input.start, input.end, frequency],
  );
  if (existing[0]) throw new HttpError(409, "Payroll has already been run for this period.");

  const preview = await previewPayroll(input.companyId, input.start, input.end, frequency);
  if (preview.exceptions.length > 0) {
    throw new HttpError(400, "Approve or resolve every timesheet before running payroll.");
  }
  const stubs = preview.stubs;
  if (stubs.length === 0) throw new HttpError(400, "There are no approved hours in this period.");

  const grossTotal = roundMoney(stubs.reduce((sum, stub) => sum + stub.grossPay, 0));
  const netTotal = roundMoney(stubs.reduce((sum, stub) => sum + stub.netPay, 0));
  const inserted = await sql<{ id: number }>(
    `insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency)
     values ($1, $2, $3, 'processed', $4, $5, $6)
     returning id`,
    [input.companyId, input.start, input.end, grossTotal, netTotal, frequency],
  );
  const runId = inserted[0].id;
  const values: unknown[] = [];
  const placeholders = stubs.map((stub, index) => {
    const offset = index * 21;
    values.push(
      runId,
      stub.employeeId,
      stub.regularHours,
      stub.overtimeHours,
      stub.payRate,
      stub.regularPay,
      stub.overtimePay,
      stub.tips,
      stub.grossPay,
      stub.withholding,
      stub.netPay,
      stub.eligibleWages,
      stub.retirementRate,
      stub.retirementEmployee,
      stub.retirementEmployer,
      stub.federalWithholding ?? 0,
      stub.stateWithholding ?? 0,
      stub.socialSecurity ?? 0,
      stub.medicare ?? 0,
      stub.otherDeductions ?? 0,
      stub.additionalMedicare ?? 0,
    );
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10}, $${offset + 11}, $${offset + 12}, $${offset + 13}, $${offset + 14}, $${offset + 15}, $${offset + 16}, $${offset + 17}, $${offset + 18}, $${offset + 19}, $${offset + 20}, $${offset + 21})`;
  });
  await sql(
    `insert into pay_stubs
      (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer, federal_withholding, state_withholding, social_security, medicare, other_deductions, additional_medicare)
     values ${placeholders.join(", ")}`,
    values,
  );
  // Clear include_in_final_pay for any terminated employees who just received their final pay stub.
  const paidEmployeeIds = stubs.map((stub) => stub.employeeId);
  for (const empId of paidEmployeeIds) {
    await sql(
      "update employees set include_in_final_pay = false, updated_at = now() where id = $1 and company_id = $2 and status = 'terminated' and include_in_final_pay = true",
      [empId, input.companyId],
    );
  }
    await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: input.source === "automatic" ? "auto_run" : "run",
    entityType: "payroll",
    entityId: runId,
    newValues: { start: input.start, end: input.end, grossTotal, netTotal, source: input.source ?? "manual" },
  });
  return { runId, grossTotal, netTotal };
}

export async function markPayrollPaid(input: {
  companyId: number;
  start: string;
  end: string;
  frequency?: PayFrequency;
  actorSub: string;
  actorEmail: string;
  source?: "manual" | "automatic";
}): Promise<number> {
  await assertBillingAllowsPayroll(input.companyId);
  const updated = await sql<{ id: number }>(
    `update pay_runs
     set status = 'paid', paid_at = now()
     where company_id = $1 and period_start = $2 and period_end = $3 and status = 'processed'
       and ($4::text is null or pay_frequency = $4)
     returning id`,
    [input.companyId, input.start, input.end, input.frequency ?? null],
  );
  if (!updated[0]) throw new HttpError(400, "Run payroll for this period before marking it paid.");
  try {
    await sendPaydayEmails(input.companyId, updated[0].id);
  } catch (error) {
    console.error("Payday emails could not be sent", {
      runId: updated[0].id,
      detail: error instanceof Error ? error.message.slice(0, 180) : "unknown",
    });
  }
  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "paid",
    entityType: "payroll",
    entityId: updated[0].id,
    newValues: { start: input.start, end: input.end, source: input.source ?? "manual" },
  });
  return updated[0].id;
}
