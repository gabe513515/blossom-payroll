import { accessDenied, requireCompany, viewerJson } from "@/lib/access";
import { getMyTaxVault } from "@/lib/tax-vault";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;

    const url = new URL(request.url);
    const requested = url.searchParams.get("employeeId");
    if (requested && Number(requested) !== viewer.employeeId) {
      return accessDenied("You can view only your own tax forms.");
    }
    if (viewer.employeeId == null) {
      return accessDenied("Link your staff record to open your tax vault.");
    }

    const vault = await getMyTaxVault(viewer.companyId, viewer.employeeId);
    if (!vault) throw new HttpError(404, "Worker tax record was not found.");
    return viewerJson(vault);
  } catch (error) {
    return jsonError(error);
  }
}
