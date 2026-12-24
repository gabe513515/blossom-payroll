import { requireCompany, type AppRole, type CompanyViewer } from "./access";
import { sql } from "./db";
import { companyHasPosAccess, readPosCompany } from "./pos-billing";
import { HttpError } from "./validate";

export function canManagePos(role: AppRole): boolean {
  return role === "admin" || role === "specialist" || role === "manager";
}

export async function viewerIsPosCashier(viewer: CompanyViewer): Promise<boolean> {
  if (viewer.employeeId && !viewer.firm && viewer.role !== "admin") {
    const statusRows = await sql<{ status: string | null }>(
      "select status from employees where id = $1 and company_id = $2",
      [viewer.employeeId, viewer.companyId],
    );
    const status = statusRows[0]?.status ?? "active";
    if (status === "terminated" || status === "inactive") return false;
  }
  if (canManagePos(viewer.role)) return true;
  if (!viewer.employeeId) return false;
  const rows = await sql<{ pos_cashier: boolean | number | null }>(
    "select pos_cashier from employees where id = $1 and company_id = $2",
    [viewer.employeeId, viewer.companyId],
  );
  const flag = rows[0]?.pos_cashier;
  return flag === true || flag === 1;
}

export async function requirePosRegister(request: Request): Promise<CompanyViewer> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) throw viewer;
  if (!(await viewerIsPosCashier(viewer))) {
    throw new HttpError(403, "POS is available to company admins, managers, and authorized cashiers.");
  }
  return viewer;
}

export async function requirePosManager(request: Request): Promise<CompanyViewer> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) throw viewer;
  if (!canManagePos(viewer.role)) {
    throw new HttpError(403, "POS profit and loss and inventory settings are for company admins and managers.");
  }
  return viewer;
}

export async function requirePosAddon(companyId: number): Promise<void> {
  const company = await readPosCompany(companyId);
  if (!companyHasPosAccess(company)) {
    throw new HttpError(402, "Activate the $100/mo Blossom POS add-on to use the register.", "pos_addon_required");
  }
}

export function asHttpResponse(error: unknown): Response | null {
  return error instanceof Response ? error : null;
}

export async function posApi(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    const response = asHttpResponse(error);
    if (response) return response;
    const { jsonError } = await import("./validate");
    return jsonError(error);
  }
}
