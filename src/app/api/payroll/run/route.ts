import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { assertBillingAllowsPayroll } from "@/lib/billing-guard";
import { businessToday, isIsoDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { roundMoney } from "@/lib/labor";
import { asPayFrequency } from "@/lib/pay-schedule";
import { assertPayWindow } from "@/lib/payroll";
import { previewPayroll } from "@/lib/payroll-data";
import { getCompanyProfile } from "@/lib/queries";
import { asRecord, HttpError, jsonError, payFrequency, requiredDate } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await assertBillingAllowsPayroll(manager.companyId);
    const body = asRecord(await request.json());
    const start = requiredDate(body.start, "Period start");
    const end = requiredDate(body.end, "Period end");
    const company = await getCompanyProfile(manager.companyId);
    const schedule = asPayFrequency(company.pay_schedule);
    const frequency = body.frequency == null ? schedule : payFrequency(body.frequency);
    if (frequency !== schedule) {
      throw new HttpError(400, "Payroll uses this company's weekly or biweekly schedule.");
    }
    if (!isIsoDate(start) || end < start) throw new HttpError(400, "Pay period dates are invalid.");
    assertPayWindow(start, end, frequency);
    if (end >= businessToday()) throw new HttpError(400, "Payroll can be run after the pay period closes.");

    const existing = await sql<{ id: number }>(
      "select id from pay_runs where company_id = $1 and period_start = $2 and period_end = $3 and pay_frequency = $4",
      [manager.companyId, start, end, frequency],
    );
    if (existing[0]) throw new HttpError(409, "Payroll has already been run for this period.");

    const preview = await previewPayroll(manager.companyId, start, end, frequency);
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
      [manager.companyId, start, end, grossTotal, netTotal, frequency],
    );
    const runId = inserted[0].id;
    const values: unknown[] = [];
    const placeholders = stubs.map((stub, index) => {
      const offset = index * 20;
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
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10}, $${offset + 11}, $${offset + 12}, $${offset + 13}, $${offset + 14}, $${offset + 15}, $${offset + 16}, $${offset + 17}, $${offset + 18}, $${offset + 19}, $${offset + 20})`;
    });
    await sql(
      `insert into pay_stubs
        (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer, federal_withholding, state_withholding, social_security, medicare, other_deductions)
       values ${placeholders.join(", ")}`,
      values,
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "run",
      entityType: "payroll",
      entityId: runId,
      newValues: { start, end, grossTotal, netTotal },
    });
    return Response.json({ ok: true, runId, grossTotal, netTotal });
  } catch (error) {
    return jsonError(error);
  }
}
