import { confirmCompanyPasswordAccount, pendingPasswordAccounts } from "@/lib/accounts";
import { requireCompany, viewerJson } from "@/lib/access";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function canConfirm(role: string): boolean {
  return role === "admin" || role === "specialist";
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canConfirm(viewer.role)) throw new HttpError(403, "Company admins and payroll specialists only.");
    return viewerJson({ accounts: await pendingPasswordAccounts(viewer.companyId, viewer.firm) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canConfirm(viewer.role)) throw new HttpError(403, "Company admins and payroll specialists only.");
    const body = asRecord(await request.json());
    await confirmCompanyPasswordAccount(viewer.companyId, emailAddress(body.email), viewer.firm);
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
