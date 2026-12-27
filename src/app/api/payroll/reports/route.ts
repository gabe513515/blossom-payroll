import { requireManager } from "@/lib/access";
import { decryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { buildEftpsDepositCalendar } from "@/lib/eftps-schedule";
import {
  buildCashRequirementReport,
  buildDepartmentLocationLaborReport,
  buildPayrollRegisterCsv,
  buildPayrollRegisterPdf,
  buildPrworaNewHireCsv,
  buildWorkersCompReport,
  type PayrollRegisterRow,
} from "@/lib/payroll-reports";
import { getCompanyProfile } from "@/lib/queries";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") ?? "register-csv";
    const runIdParam = url.searchParams.get("runId");
    const [company, einRows] = await Promise.all([
      getCompanyProfile(manager.companyId),
      sql<{ ein: string | null }>("select ein from companies where id = $1", [manager.companyId]),
    ]);
    const companyEin = decryptSecret(einRows[0]?.ein ?? "").trim();
    const companyState = company.tax_state || "TX";

    if (kind === "new-hire-prwora") {
      const hires = await sql<{
        first_name: string;
        last_name: string;
        address: string | null;
        state: string | null;
        hire_date: string;
      }>(
        `select e.first_name, e.last_name, e.address, coalesce(r.state, e.state, $2) as state, r.hire_date::text as hire_date
         from new_hire_reports r
         join employees e on e.id = r.employee_id
         where r.company_id = $1
         order by r.hire_date desc`,
        [manager.companyId, companyState],
      );
      const csv = buildPrworaNewHireCsv(
        hires.map((h) => ({
          employeeFirstName: h.first_name,
          employeeLastName: h.last_name,
          employeeSsn: "",
          employeeAddress: h.address || "",
          employeeCity: "",
          employeeState: h.state || companyState,
          employeeZip: "",
          hireDate: h.hire_date,
          workState: h.state || companyState,
          employerFein: companyEin,
          employerName: company.name,
          employerAddress: "",
          employerCity: "",
          employerState: companyState,
          employerZip: "",
        })),
      );
      return new Response(csv, {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="blossom-new-hire-prwora.csv"',
          "cache-control": "private, no-store",
        },
      });
    }

    if (kind === "eftps-schedule") {
      const runs = await sql<{ id: number; period_end: string; deposit: string }>(
        `select r.id, r.period_end::text as period_end,
                coalesce(sum(s.federal_withholding + s.social_security * 2 + s.medicare * 2), 0)::text as deposit
         from pay_runs r
         left join pay_stubs s on s.pay_run_id = r.id
         where r.company_id = $1 and r.status <> 'voided'
         group by r.id, r.period_end
         order by r.period_end desc
         limit 26`,
        [manager.companyId],
      );
      const lookback = runs.reduce((sum, r) => sum + Number(r.deposit), 0);
      return Response.json(
        buildEftpsDepositCalendar({
          lookbackTaxLiability: lookback,
          runs: runs.map((r) => ({ runId: r.id, payDate: r.period_end, depositAmount: Number(r.deposit) })),
        }),
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const runId = runIdParam
      ? Number(runIdParam)
      : (
          await sql<{ id: number }>(
            "select id from pay_runs where company_id = $1 and status <> 'voided' order by id desc limit 1",
            [manager.companyId],
          )
        )[0]?.id;

    const runMeta = runId
      ? (
          await sql<{ period_start: string; period_end: string }>(
            "select period_start::text as period_start, period_end::text as period_end from pay_runs where id = $1 and company_id = $2",
            [runId, manager.companyId],
          )
        )[0]
      : null;

    const stubRows = runId
      ? await sql<{
          employee_id: number;
          name: string;
          department: string | null;
          worker_type: string | null;
          regular_hours: string;
          overtime_hours: string;
          hourly_rate: string;
          gross_pay: string;
          federal_withholding: string;
          state_withholding: string;
          social_security: string;
          medicare: string;
          net_pay: string;
        }>(
          `select s.employee_id, e.first_name || ' ' || e.last_name as name,
                  coalesce(d.name, 'General') as department,
                  coalesce(e.worker_type, 'w2') as worker_type,
                  coalesce(s.regular_hours, 0)::text as regular_hours,
                  coalesce(s.overtime_hours, 0)::text as overtime_hours,
                  coalesce(e.hourly_rate, 0)::text as hourly_rate,
                  coalesce(s.gross_pay, 0)::text as gross_pay,
                  coalesce(s.federal_withholding, 0)::text as federal_withholding,
                  coalesce(s.state_withholding, 0)::text as state_withholding,
                  coalesce(s.social_security, 0)::text as social_security,
                  coalesce(s.medicare, 0)::text as medicare,
                  coalesce(s.net_pay, 0)::text as net_pay
           from pay_stubs s
           join employees e on e.id = s.employee_id
           left join departments d on d.id = e.department_id
           where s.pay_run_id = $1 and e.company_id = $2
           order by e.last_name, e.first_name`,
          [runId, manager.companyId],
        )
      : [];

    const rows: PayrollRegisterRow[] = stubRows.map((s) => ({
      employeeId: s.employee_id,
      employeeName: s.name,
      department: s.department || "General",
      workerType: s.worker_type || "w2",
      regularHours: Number(s.regular_hours),
      overtimeHours: Number(s.overtime_hours),
      hourlyRate: Number(s.hourly_rate),
      grossPay: Number(s.gross_pay),
      federalTax: Number(s.federal_withholding),
      stateTax: Number(s.state_withholding),
      socialSecurity: Number(s.social_security),
      medicare: Number(s.medicare),
      netPay: Number(s.net_pay),
    }));

    if (kind === "register-pdf") {
      const pdf = buildPayrollRegisterPdf({
        companyName: company.name,
        periodStart: runMeta?.period_start ?? "",
        periodEnd: runMeta?.period_end ?? "",
        rows,
      });
      return new Response(new Uint8Array(pdf), {
        status: 200,
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="blossom-payroll-register-${runId ?? "latest"}.pdf"`,
          "cache-control": "private, no-store",
        },
      });
    }

    if (kind === "cash-requirement") {
      return Response.json(buildCashRequirementReport({ rows }), {
        headers: { "cache-control": "private, no-store" },
      });
    }

    if (kind === "labor-cost") {
      return Response.json(buildDepartmentLocationLaborReport(rows), {
        headers: { "cache-control": "private, no-store" },
      });
    }

    if (kind === "workers-comp") {
      const wc = buildWorkersCompReport(rows);
      return new Response(wc.csv, {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-workers-comp-${runId ?? "latest"}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }

    return new Response(buildPayrollRegisterCsv(rows), {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="blossom-payroll-register-${runId ?? "latest"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
