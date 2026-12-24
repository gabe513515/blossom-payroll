import { requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { deleteCustomBenefit, getCustomBenefit, parseCustomBenefit, updateCustomBenefit } from "@/lib/custom-benefits";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function admin(request: Request) {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  if (!runsPayroll(viewer.role)) throw new HttpError(403, "Company admins and payroll specialists only.");
  return viewer;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await admin(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Benefit");
    const before = await getCustomBenefit(viewer.companyId, id);
    if (!before) throw new HttpError(404, "Benefit was not found.");
    const input = parseCustomBenefit(asRecord(await request.json()));
    const benefit = await updateCustomBenefit(viewer.companyId, id, input);
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "update",
      entityType: "custom_benefit",
      entityId: id,
      oldValues: { name: before.name },
      newValues: { name: input.name, category: input.category },
    });
    return viewerJson({ benefit });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await admin(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Benefit");
    const before = await getCustomBenefit(viewer.companyId, id);
    if (!before || !(await deleteCustomBenefit(viewer.companyId, id))) throw new HttpError(404, "Benefit was not found.");
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "delete",
      entityType: "custom_benefit",
      entityId: id,
      oldValues: { name: before.name },
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
