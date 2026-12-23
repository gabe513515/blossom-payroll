import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { asPayFrequency } from "@/lib/pay-schedule";
import { paydayFor } from "@/lib/payroll";
import { buildPayrollChecksHtml, type CheckStubLine } from "@/lib/payroll-checks";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RunRow = { id: number; period_start: string; period_end: string; pay_frequency: string };
type CompanyRow = {
  name: string;
  payroll_display_name: string;
  payroll_footer: string;
  ach_bank_name: string;
  payday_offset_days: number | string | null;
};
type StubRow = {
  employee_id: number;
  employee_name: string;
  regular_hours: string | number;
  overtime_hours: string | number;
  regular_pay: string | number;
  overtime_pay: string | number;
  tips: string | number;
  gross_pay: string | number;
  federal_withholding: string | number;
  state_withholding: string | number;
  social_security: string | number;
  medicare: string | number;
  retirement_employee: string | number;
  other_deductions: string | number;
  net_pay: string | number;
};

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rawId = (await context.params).id;
    if (!/^\d{1,10}$/.test(rawId)) throw new HttpError(404, "Pay run was not found.");
    const runId = requiredId(rawId, "Pay run");

    const run = (
      await sql<RunRow>(
        `select id, period_start::text as period_start, period_end::text as period_end, pay_frequency
         from pay_runs where id = $1 and company_id = $2`,
        [runId, manager.companyId],
      )
    )[0];
    if (!run) throw new HttpError(404, "Pay run was not found.");

    const company = (
      await sql<CompanyRow>(
        "select name, payroll_display_name, payroll_footer, ach_bank_name, payday_offset_days from companies where id = $1",
        [manager.companyId],
      )
    )[0];
    if (!company) throw new HttpError(404, "Company was not found.");

    const url = new URL(request.url);
    const startParam = url.searchParams.get("start") ?? "";
    let startCheckNumber = 1001;
    if (startParam !== "") {
      if (!/^\d{1,9}$/.test(startParam) || Number(startParam) < 1) {
        return Response.json(
          { error: "Starting check number must be a whole number of 1 or more." },
          { status: 400, headers: PRIVATE_HEADERS },
        );
      }
      startCheckNumber = Number(startParam);
    }

    const periodStart = String(run.period_start).slice(0, 10);
    const periodEnd = String(run.period_end).slice(0, 10);
    const offset = Number(company.payday_offset_days ?? 5);
    const payDate = paydayFor(periodEnd, asPayFrequency(run.pay_frequency), Number.isFinite(offset) ? offset : 5);

    const rows = await sql<StubRow>(
      `select s.employee_id, e.first_name || ' ' || e.last_name as employee_name, s.regular_hours, s.overtime_hours,
              s.regular_pay, s.overtime_pay, s.tips, s.gross_pay, s.federal_withholding, s.state_withholding,
              s.social_security, s.medicare, s.retirement_employee, s.other_deductions, s.net_pay
       from pay_stubs s
       join employees e on e.id = s.employee_id
       where s.pay_run_id = $1 and e.company_id = $2
       order by e.last_name, e.first_name, e.id`,
      [runId, manager.companyId],
    );

    const year = periodEnd.slice(0, 4);
    const ytdRows = await sql<{ employee_id: number; gross: string | number; net: string | number }>(
      `select s.employee_id, coalesce(sum(s.gross_pay), 0) as gross, coalesce(sum(s.net_pay), 0) as net
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where r.company_id = $1 and r.period_end >= $2 and (r.period_end < $3 or (r.period_end = $3 and r.id <= $4))
       group by s.employee_id`,
      [manager.companyId, `${year}-01-01`, periodEnd, runId],
    );
    const ytd = new Map(ytdRows.map((row) => [row.employee_id, { gross: num(row.gross), net: num(row.net) }]));

    const stubs: CheckStubLine[] = rows.map((row) => ({
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      regularHours: num(row.regular_hours),
      overtimeHours: num(row.overtime_hours),
      regularPay: num(row.regular_pay),
      overtimePay: num(row.overtime_pay),
      tips: num(row.tips),
      grossPay: num(row.gross_pay),
      federalWithholding: num(row.federal_withholding),
      stateWithholding: num(row.state_withholding),
      socialSecurity: num(row.social_security),
      medicare: num(row.medicare),
      retirementEmployee: num(row.retirement_employee),
      otherDeductions: num(row.other_deductions),
      netPay: num(row.net_pay),
      ytdGross: ytd.get(row.employee_id)?.gross ?? num(row.gross_pay),
      ytdNet: ytd.get(row.employee_id)?.net ?? num(row.net_pay),
    }));

    const result = buildPayrollChecksHtml({
      runId,
      company: {
        name: company.payroll_display_name || company.name,
        bankName: company.ach_bank_name || "",
        footer: company.payroll_footer || "",
      },
      stubs,
      payDate,
      periodStart,
      periodEnd,
      startCheckNumber,
    });

    return new Response(result.html, {
      headers: {
        ...PRIVATE_HEADERS,
        "content-type": "text/html; charset=utf-8",
        "content-disposition": `inline; filename="blossom-payroll-checks-${runId}.html"`,
        "x-check-count": String(result.checkCount),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
