import { requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { createCustomBenefit, listCustomBenefits, parseCustomBenefit } from "@/lib/custom-benefits";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson({ benefits: await listCustomBenefits(viewer.companyId), canEdit: runsPayroll(viewer.role) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!runsPayroll(viewer.role)) throw new HttpError(403, "Company admins and payroll specialists only.");
    const input = parseCustomBenefit(asRecord(await request.json()));
    const benefit = await createCustomBenefit(viewer.companyId, input);
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "create",
      entityType: "custom_benefit",
      entityId: benefit.id,
      newValues: { name: benefit.name, category: benefit.category },
    });
    return viewerJson({ benefit }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
