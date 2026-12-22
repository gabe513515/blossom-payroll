import { readAdminCompany, terminateCompany } from "@/lib/admin-data";
import { viewerJson } from "@/lib/access";
import { requireSuperAdmin } from "@/lib/super-admin";
import { asRecord, HttpError, jsonError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

function companyIdFrom(value: string): number {
  const companyId = Number(value);
  if (!Number.isInteger(companyId) || companyId <= 0) throw new HttpError(400, "Company is invalid.");
  return companyId;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const { id } = await context.params;
    const company = await readAdminCompany(companyIdFrom(id));
    if (!company) throw new HttpError(404, "Company was not found.");
    return viewerJson({ company });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const { id } = await context.params;
    const body = asRecord(await request.json().catch(() => ({})));
    const confirmName = typeof body.confirmName === "string" ? body.confirmName : "";
    const reason = optionalString(body.reason, "Termination note", 500);
    const result = await terminateCompany(companyIdFrom(id), confirmName, reason);
    return viewerJson(result);
  } catch (error) {
    return jsonError(error);
  }
}
