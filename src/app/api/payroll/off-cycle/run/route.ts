import { requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import {
  asOffCycleKind,
  asWithholdingMethod,
  previewOffCyclePayroll,
  runOffCyclePayroll,
  type OffCycleItemInput,
} from "@/lib/off-cycle";
import { requireStepUp } from "@/lib/step-up";
import { asRecord, HttpError, jsonError, optionalString, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rows = await sql<{
      id: number;
      run_kind: string;
      pay_date: string | null;
      period_end: string;
      tax_year: number | null;
      supplemental_method: string;
      off_cycle_reason: string;
      status: string;
      gross_total: string | number;
      net_total: string | number;
      created_at: string;
      employee_count: string | number;
    }>(
      `select r.id, r.run_kind, r.pay_date::text as pay_date, r.period_end::text as period_end,
              r.tax_year, r.supplemental_method, r.off_cycle_reason, r.status,
              r.gross_total, r.net_total, r.created_at::text as created_at,
              count(s.id) as employee_count
       from pay_runs r
       left join pay_stubs s on s.pay_run_id = r.id
       where r.company_id = $1 and r.run_kind in ('bonus', 'commission', 'final_paycheck', 'correction')
       group by r.id
       order by r.id desc
       limit 30`,
      [manager.companyId],
    );
    return viewerJson({
      runs: rows.map((r) => ({
        id: r.id,
        runKind: r.run_kind,
        payDate: (r.pay_date || r.period_end || "").slice(0, 10),
        taxYear: r.tax_year ?? Number((r.pay_date || r.period_end || "").slice(0, 4)),
        withholdingMethod: r.supplemental_method || "standard",
        reason: r.off_cycle_reason || "",
        status: r.status,
        grossTotal: Number(r.gross_total ?? 0),
        netTotal: Number(r.net_total ?? 0),
        employeeCount: Number(r.employee_count ?? 0),
        createdAt: r.created_at,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const previewOnly = body.preview === true;
    if (!previewOnly) {
      await requireStepUp(request);
    }

    const kind = asOffCycleKind(body.kind);
    const payDate = requiredString(body.payDate, "Pay date", 10);
    const withholdingMethod = asWithholdingMethod(body.withholdingMethod);
    const reason = optionalString(body.reason, "Reason", 240);
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new HttpError(400, "Select at least one employee and enter an amount.");
    }
    const items: OffCycleItemInput[] = body.items.map((raw) => {
      const rec = asRecord(raw);
      return {
        employeeId: Number(rec.employeeId),
        amount: Number(rec.amount),
        note: typeof rec.note === "string" ? rec.note : "",
      };
    });

    if (previewOnly) {
      const preview = await previewOffCyclePayroll({
        companyId: manager.companyId,
        kind,
        payDate,
        withholdingMethod,
        items,
      });
      return viewerJson({ ok: true, preview });
    }

    const result = await runOffCyclePayroll({
      companyId: manager.companyId,
      kind,
      payDate,
      withholdingMethod,
      reason,
      items,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    return viewerJson({ ok: true, ...result }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
