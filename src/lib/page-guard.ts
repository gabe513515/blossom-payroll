import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { canManageHiring, canUseOpsTemplates, requireCompany, runsPayroll, type CompanyViewer } from "./access";

export async function incomingPageRequest(path: string): Promise<Request> {
  const headerList = await headers();
  const cookieStore = await cookies();
  const requestHeaders = new Headers();
  const cookie = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  if (cookie) requestHeaders.set("cookie", cookie);
  for (const name of ["x-cursor-identity", "x-cursor-identity-v2"]) {
    const value = headerList.get(name);
    if (value) requestHeaders.set(name, value);
  }
  return new Request(`http://127.0.0.1${path}`, { headers: requestHeaders });
}

async function companyViewer(path: string): Promise<CompanyViewer> {
  const viewer = await requireCompany(await incomingPageRequest(path));
  if (viewer instanceof Response) {
    if (viewer.status === 401) redirect("/signin");
    if (viewer.status === 402) redirect("/billing");
    redirect("/");
  }
  return viewer;
}

export async function requirePayrollPage(path: string): Promise<CompanyViewer> {
  const viewer = await companyViewer(path);
  if (!runsPayroll(viewer.role)) redirect("/");
  return viewer;
}

export async function requireHiringPage(path: string): Promise<CompanyViewer> {
  const viewer = await companyViewer(path);
  if (!canManageHiring(viewer.role)) redirect("/");
  return viewer;
}

export async function requireOpsTemplatesPage(path: string): Promise<CompanyViewer> {
  const viewer = await companyViewer(path);
  if (!canUseOpsTemplates(viewer.role)) redirect("/");
  return viewer;
}

export async function requireAdminPage(path: string): Promise<CompanyViewer> {
  const viewer = await companyViewer(path);
  if (viewer.role !== "admin") redirect("/");
  return viewer;
}

export async function requireCompanyPage(path: string): Promise<CompanyViewer> {
  return companyViewer(path);
}
