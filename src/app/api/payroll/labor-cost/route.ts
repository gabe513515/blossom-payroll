import { requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import {
  buildLaborCostBreakdown,
  buildLaborCostCsv,
  type PayrollRegisterRow,
} from "@/lib/payroll-reports";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;

    const url = new URL(request.url);
    const runIdParam = url.searchParams.get("runId");
    const format = url.searchParams.get("format") ?? "json";

    let runId = runIdParam && /^\d+$/.test(runIdParam) ? Number(runIdParam) : null;
    if (!runId) {
      const latest = await sql<{ id: number }>(
        "select id from pay_runs where company_id = $1 and status <> 'voided' order by id desc limit 1",
        [manager.companyId],
      );
      runId = latest[0]?.id ?? null;
    }

    if (!runId) {
      const empty = buildLaborCostBreakdown([]);
      if (format === "csv") {
        return new Response(buildLaborCostCsv([]), {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="blossom-labor-cost.csv"',
            "cache-control": "private, no-store",
          },
        });
      }
      return viewerJson({ runId: null, ...empty });
    }

    const stubs = await sql<{
      employee_id: number;
      employee_name: string;
      department: string;
      cost_center_code: string;
      location: string;
      location_code: string;
      worker_type: string;
      regular_hours: string | number;
      overtime_hours: string | number;
      pay_rate: string | number;
      gross_pay: string | number;
      federal_withholding: string | number;
      state_withholding: string | number;
      social_security: string | number;
      medicare: string | number;
      net_pay: string | number;
      cash_tips: string | number;
      charged_tips: string | number;
      tip_makeup_pay: string | number;
    }>(
      `select s.employee_id,
              e.first_name || ' ' || e.last_name as employee_name,
              coalesce(d.name, 'General') as department,
              coalesce(nullif(e.cost_center_code, ''), coalesce(d.cost_center_code, '')) as cost_center_code,
              coalesce(w.name, 'Primary Location') as location,
              coalesce(w.location_code, '') as location_code,
              coalesce(e.worker_type, 'w2') as worker_type,
              s.regular_hours, s.overtime_hours, s.pay_rate, s.gross_pay,
              s.federal_withholding, s.state_withholding, s.social_security, s.medicare, s.net_pay,
              coalesce(s.cash_tips, 0) as cash_tips,
              coalesce(s.charged_tips, 0) as charged_tips,
              coalesce(s.tip_makeup_pay, 0) as tip_makeup_pay
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       join employees e on e.id = s.employee_id
       left join departments d on d.id = coalesce(s.department_id, e.department_id)
       left join company_worksites w on w.id = coalesce(s.worksite_id, e.worksite_id)
       where r.id = $1 and r.company_id = $2 and r.status <> 'voided'
       order by location, department, employee_name`,
      [runId, manager.companyId],
    );

    const rows: PayrollRegisterRow[] = stubs.map((s) => ({
      employeeId: s.employee_id,
      employeeName: s.employee_name,
      department: s.department,
      costCenterCode: s.cost_center_code,
      location: s.location,
      locationCode: s.location_code,
      workerType: s.worker_type,
      regularHours: Number(s.regular_hours ?? 0),
      overtimeHours: Number(s.overtime_hours ?? 0),
      hourlyRate: Number(s.pay_rate ?? 0),
      grossPay: Number(s.gross_pay ?? 0),
      federalTax: Number(s.federal_withholding ?? 0),
      stateTax: Number(s.state_withholding ?? 0),
      socialSecurity: Number(s.social_security ?? 0),
      medicare: Number(s.medicare ?? 0),
      netPay: Number(s.net_pay ?? 0),
      cashTips: Number(s.cash_tips ?? 0),
      chargedTips: Number(s.charged_tips ?? 0),
      tipMakeupPay: Number(s.tip_makeup_pay ?? 0),
    }));

    if (format === "csv") {
      return new Response(buildLaborCostCsv(rows), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-labor-cost-run-${runId}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }

    return viewerJson({
      runId,
      ...buildLaborCostBreakdown(rows),
    });
  } catch (error) {
    return jsonError(error);
  }
}
