import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { getEmployee } from "@/lib/queries";
import {
  asRecord,
  HttpError,
  jsonError,
  optionalNonNegativeMoney,
  optionalTaxYear,
  requiredId,
  workerType,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Employee");
    const existing = await getEmployee(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Employee was not found.");

    const body = asRecord(await request.json());
    const nextWorkerType = body.workerType == null ? (existing.workerType ?? "w2") : workerType(body.workerType);
    const priorYtdYear = body.priorYtdYear === undefined ? (existing.priorYtdYear ?? null) : optionalTaxYear(body.priorYtdYear);
    const priorYtdGross = body.priorYtdGross === undefined ? (existing.priorYtdGross ?? 0) : optionalNonNegativeMoney(body.priorYtdGross, "Prior YTD gross wages");
    const priorYtdSsWages = body.priorYtdSsWages === undefined ? (existing.priorYtdSsWages ?? 0) : optionalNonNegativeMoney(body.priorYtdSsWages, "Prior YTD Social Security wages");
    const priorYtdFutaWages = body.priorYtdFutaWages === undefined ? (existing.priorYtdFutaWages ?? 0) : optionalNonNegativeMoney(body.priorYtdFutaWages, "Prior YTD FUTA wages");
    const priorYtdFedWithholding = body.priorYtdFedWithholding === undefined ? (existing.priorYtdFedWithholding ?? 0) : optionalNonNegativeMoney(body.priorYtdFedWithholding, "Prior YTD federal withholding");
    const priorYtdStateWithholding = body.priorYtdStateWithholding === undefined ? (existing.priorYtdStateWithholding ?? 0) : optionalNonNegativeMoney(body.priorYtdStateWithholding, "Prior YTD state withholding");

    await sql(
      `update employees
       set worker_type = $1,
           prior_ytd_year = $2,
           prior_ytd_gross = $3,
           prior_ytd_ss_wages = $4,
           prior_ytd_futa_wages = $5,
           prior_ytd_fed_withholding = $6,
           prior_ytd_state_withholding = $7,
           updated_at = now()
       where id = $8 and company_id = $9`,
      [
        nextWorkerType,
        priorYtdYear,
        priorYtdGross,
        priorYtdSsWages,
        priorYtdFutaWages,
        priorYtdFedWithholding,
        priorYtdStateWithholding,
        id,
        manager.companyId,
      ],
    );

    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update_prior_ytd",
      entityType: "employee",
      entityId: id,
      oldValues: {
        workerType: existing.workerType ?? "w2",
        priorYtdYear: existing.priorYtdYear ?? null,
        priorYtdGross: existing.priorYtdGross ?? 0,
      },
      newValues: {
        workerType: nextWorkerType,
        priorYtdYear,
        priorYtdGross,
        priorYtdSsWages,
        priorYtdFutaWages,
        priorYtdFedWithholding,
        priorYtdStateWithholding,
      },
    });

    return Response.json({ employee: await getEmployee(manager.companyId, id) });
  } catch (error) {
    return jsonError(error);
  }
}
