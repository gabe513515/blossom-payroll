import { listAdminCompanies } from "@/lib/admin-data";
import { viewerJson } from "@/lib/access";
import { requireSuperAdmin } from "@/lib/super-admin";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    return viewerJson({ companies: await listAdminCompanies() });
  } catch (error) {
    return jsonError(error);
  }
}
