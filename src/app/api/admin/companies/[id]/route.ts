import { readAdminCompany } from "@/lib/admin-data";
import { viewerJson } from "@/lib/access";
import { requireSuperAdmin } from "@/lib/super-admin";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const { id } = await context.params;
    const companyId = Number(id);
    if (!Number.isInteger(companyId) || companyId <= 0) throw new HttpError(400, "Company is invalid.");
    const company = await readAdminCompany(companyId);
    if (!company) throw new HttpError(404, "Company was not found.");
    return viewerJson({ company });
  } catch (error) {
    return jsonError(error);
  }
}
