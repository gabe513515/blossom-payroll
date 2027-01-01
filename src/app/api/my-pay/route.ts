import { accessDenied, requireCompany, viewerJson } from "@/lib/access";
import { businessToday, payPeriodFor } from "@/lib/dates";
import { sql } from "@/lib/db";
import { asPayFrequency } from "@/lib/pay-schedule";
import { paydayFor } from "@/lib/payroll";
import { employeeRecord } from "@/lib/people";
import { ensurePtoBalance } from "@/lib/pto";
import { getCompanyProfile, getEmployee, listShifts, listTimesheets, withBankDetails } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const requested = url.searchParams.get("employeeId");
    if (requested && Number(requested) !== viewer.employeeId) {
      return accessDenied("You can open only your own pay.");
    }
    if (viewer.employeeId == null) return accessDenied("Link your staff record to open My Pay.");
    const employee = await getEmployee(viewer.companyId, viewer.employeeId);
    if (!employee) throw new HttpError(404, "Employee was not found.");
    const company = await getCompanyProfile(viewer.companyId);
    const frequency = asPayFrequency(company.pay_schedule);
    const today = businessToday(company.timezone);
    const period = payPeriodFor(today, frequency);
    const payday = paydayFor(period.end, frequency, Number(company.payday_offset_days ?? 5));
    const record = await employeeRecord(viewer.companyId, viewer.employeeId, viewer.companyName);
    if (!record) throw new HttpError(404, "Employee was not found.");
    const bank = (
      await sql<{ bank_routing: string; bank_account: string; bank_account_type: string }>(
        "select bank_routing, bank_account, bank_account_type from employees where id = $1 and company_id = $2",
        [viewer.employeeId, viewer.companyId],
      )
    )[0];
    if (bank) record.employee = withBankDetails(record.employee, bank);

    const [timesheets, documents, years, stubs, ptoBalance, ptoRequests, shifts] = await Promise.all([
      listTimesheets(viewer.companyId, period.start, period.end),
      sql(
        `select d.id, d.title, d.category, d.requires_ack as "requiresAck",
                exists(select 1 from document_acknowledgments a where a.document_id = d.id and a.employee_id = $2) as acknowledged
         from company_documents d
         where d.company_id = $1
         order by d.title`,
        [viewer.companyId, viewer.employeeId],
      ),
      sql<{
        year: string;
        wages: string | number;
        federal_withholding: string | number;
        social_security: string | number;
        medicare: string | number;
        state_withholding: string | number;
        withheld: string | number;
        net_pay: string | number;
      }>(
        `select coalesce(r.tax_year, cast(substr(coalesce(r.pay_date::text, r.period_end::text), 1, 4) as integer)) as year,
                coalesce(sum(s.gross_pay), 0) as wages,
                coalesce(sum(s.federal_withholding), 0) as federal_withholding,
                coalesce(sum(s.social_security), 0) as social_security,
                coalesce(sum(s.medicare + coalesce(s.additional_medicare, 0)), 0) as medicare,
                coalesce(sum(s.state_withholding), 0) as state_withholding,
                coalesce(sum(s.withholding), 0) as withheld,
                coalesce(sum(s.net_pay), 0) as net_pay
         from pay_stubs s
         join pay_runs r on r.id = s.pay_run_id
         where s.employee_id = $1 and r.company_id = $2 and r.status <> 'voided'
         group by coalesce(r.tax_year, cast(substr(coalesce(r.pay_date::text, r.period_end::text), 1, 4) as integer))
         order by year desc`,
        [viewer.employeeId, viewer.companyId],
      ),
      sql<{
        run_id: number;
        period_start: string;
        period_end: string;
        gross_pay: string | number;
        withholding: string | number;
        net_pay: string | number;
        status: string;
      }>(
        `select r.id as run_id, r.period_start::text as period_start, r.period_end::text as period_end,
                s.gross_pay, s.withholding, s.net_pay, r.status
         from pay_stubs s join pay_runs r on r.id = s.pay_run_id
         where s.employee_id = $1 and r.company_id = $2
         order by r.period_end desc`,
        [viewer.employeeId, viewer.companyId],
      ),
      ensurePtoBalance(viewer.companyId, viewer.employeeId),
      sql<{ id: number; start_date: string; end_date: string; hours: string | number; status: string; reason: string }>(
        `select id, start_date::text as start_date, end_date::text as end_date, hours, status, reason
         from pto_requests
         where company_id = $1 and employee_id = $2
         order by start_date desc
         limit 5`,
        [viewer.companyId, viewer.employeeId],
      ).catch(() => []),
      listShifts(viewer.companyId, today, payday).catch(() => []),
    ]);

    const ownTimesheets = timesheets.filter((row) => row.employeeId === viewer.employeeId);
    const hours = ownTimesheets.reduce((sum, row) => sum + row.paidHours, 0);
    const nextShift =
      shifts
        .filter((shift) => shift.employeeId === viewer.employeeId && shift.date >= today)
        .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))[0] ?? null;

    return viewerJson({
      companyName: company.name,
      payFrequency: frequency,
      employee: record.employee,
      payday,
      period,
      hours: Math.round(hours * 100) / 100,
      estimatedEarnings: Math.round(hours * employee.payRate * 100) / 100,
      ptoBalance,
      ptoRequests: ptoRequests.map((req) => ({
        id: req.id,
        startDate: String(req.start_date).slice(0, 10),
        endDate: String(req.end_date).slice(0, 10),
        hours: Number(req.hours ?? 0),
        status: req.status,
        reason: req.reason ?? "",
      })),
      nextShift,
      stubs: stubs.map((stub) => ({
        runId: stub.run_id,
        start: String(stub.period_start).slice(0, 10),
        end: String(stub.period_end).slice(0, 10),
        grossPay: Number(stub.gross_pay),
        withholding: Number(stub.withholding),
        netPay: Number(stub.net_pay),
        status: stub.status,
      })),
      w2ByYear: years.map((row) => ({
        year: Number(row.year),
        wages: Number(row.wages),
        federalWithholding: Number(row.federal_withholding),
        socialSecurity: Number(row.social_security),
        medicare: Number(row.medicare),
        stateWithholding: Number(row.state_withholding),
        withheld: Number(row.withheld),
        netPay: Number(row.net_pay),
      })),
      documents,
      w4: {
        filingStatus: record.employee.w4FilingStatus || "",
        extraWithholding: record.employee.w4ExtraWithholding ?? 0,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
