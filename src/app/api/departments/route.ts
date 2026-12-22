import { requireCompany, viewerJson } from "@/lib/access";
import { listDepartments } from "@/lib/queries";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson({ departments: await listDepartments(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
