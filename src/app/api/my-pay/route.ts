import { accessDenied, requireCompany, viewerJson } from "@/lib/access";
import { businessToday, payPeriodFor } from "@/lib/dates";
import { sql } from "@/lib/db";
import { asPayFrequency } from "@/lib/pay-schedule";
import { paydayFor } from "@/lib/payroll";
import { employeeRecord } from "@/lib/people";
import { ensurePtoBalance } from "@/lib/pto";
import { getCompanyProfile, getEmployee, listTimesheets, withBankDetails } from "@/lib/queries";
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
    const period = payPeriodFor(businessToday(company.timezone), frequency);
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
    const timesheets = (await listTimesheets(viewer.companyId, period.start, period.end)).filter(
      (row) => row.employeeId === viewer.employeeId,
    );
    const hours = timesheets.reduce((sum, row) => sum + row.paidHours, 0);
    const documents = await sql(
      `select d.id, d.title, d.category, d.requires_ack as "requiresAck",
              exists(select 1 from document_acknowledgments a where a.document_id = d.id and a.employee_id = $2) as acknowledged
       from company_documents d
       where d.company_id = $1
       order by d.title`,
      [viewer.companyId, viewer.employeeId],
    );
    const years = await sql<{ year: string; wages: string | number; withheld: string | number }>(
      `select substr(r.period_end::text, 1, 4) as year,
              coalesce(sum(s.gross_pay), 0) as wages,
              coalesce(sum(s.withholding), 0) as withheld
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where s.employee_id = $1 and r.company_id = $2
       group by substr(r.period_end::text, 1, 4)
       order by year desc`,
      [viewer.employeeId, viewer.companyId],
    );
    const stubs = await sql<{ run_id: number; period_start: string; period_end: string; net_pay: string | number; status: string }>(
      `select r.id as run_id, r.period_start::text as period_start, r.period_end::text as period_end, s.net_pay, r.status
       from pay_stubs s join pay_runs r on r.id = s.pay_run_id
       where s.employee_id = $1 and r.company_id = $2
       order by r.period_end desc`,
      [viewer.employeeId, viewer.companyId],
    );
    return viewerJson({
      employee: record.employee,
      payday,
      period,
      hours: Math.round(hours * 100) / 100,
      estimatedEarnings: Math.round(hours * employee.payRate * 100) / 100,
      ptoBalance: await ensurePtoBalance(viewer.companyId, viewer.employeeId),
      stubs: stubs.map((stub) => ({
        runId: stub.run_id,
        start: String(stub.period_start).slice(0, 10),
        end: String(stub.period_end).slice(0, 10),
        netPay: Number(stub.net_pay),
        status: stub.status,
      })),
      w2ByYear: years.map((row) => ({
        year: Number(row.year),
        wages: Number(row.wages),
        withheld: Number(row.withheld),
      })),
      documents,
      w4: {
        filingStatus: employee.w4FilingStatus || "",
        extraWithholding: employee.w4ExtraWithholding ?? 0,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
