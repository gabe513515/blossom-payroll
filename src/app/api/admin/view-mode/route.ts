import { viewerJson } from "@/lib/access";
import {
  adminViewRedirectPath,
  clearAdminViewCookie,
  createAdminViewCookie,
  isAdminViewMode,
  listAdminViewCompanies,
  listAdminViewEmployees,
  readAdminViewCookie,
  resolveAdminViewCompany,
  resolveAdminViewEmployee,
  type AdminViewMode,
} from "@/lib/admin-view";
import { sql } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/super-admin";
import { requireStepUp } from "@/lib/step-up";
import { writeAudit } from "@/lib/audit";
import { writeSecurityEvent } from "@/lib/security-events";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parseOptionalId(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, `Invalid ${label}.`);
  }
  return n;
}

export async function GET(request: Request) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;

    const cookie = readAdminViewCookie(request);
    const active = cookie && cookie.sub === admin.sub ? cookie : null;
    const mode: AdminViewMode = active?.mode ?? "admin";
    const companies = await listAdminViewCompanies();

    const resolvedCompany =
      mode === "manager" || mode === "employee"
        ? await resolveAdminViewCompany(admin.sub, admin.email, active?.companyId ?? null, mode === "employee")
        : null;
    const employees = resolvedCompany ? await listAdminViewEmployees(resolvedCompany.id) : [];
    const resolvedEmployee =
      mode === "employee" && resolvedCompany
        ? await resolveAdminViewEmployee(resolvedCompany.id, admin.email, active?.employeeId ?? null)
        : null;

    return viewerJson({
      mode,
      companyId: active?.companyId ?? null,
      employeeId: active?.employeeId ?? null,
      resolvedCompanyId: resolvedCompany?.id ?? null,
      resolvedCompanyName: resolvedCompany?.name ?? "",
      resolvedEmployeeId: resolvedEmployee?.id ?? null,
      resolvedEmployeeName: resolvedEmployee
        ? `${resolvedEmployee.firstName} ${resolvedEmployee.lastName}`.trim()
        : "",
      companies,
      employees,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    await requireStepUp(request);

    const raw = await request.json().catch(() => null);
    const body: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const mode = body.mode;
    if (!isAdminViewMode(mode)) {
      throw new HttpError(400, "Mode must be admin, manager, employee, or public.");
    }
    await writeAudit({
      actorSub: admin.sub,
      actorEmail: admin.email,
      action: "proxy_session",
      entityType: "admin_view",
      entityId: mode,
      newValues: { mode, companyId: body.companyId ?? null, employeeId: body.employeeId ?? null },
    });
    await writeSecurityEvent({ kind: "proxy_session", actorEmail: admin.email, request, detail: { mode } });

    if (mode === "admin") {
      const response = viewerJson({
        ok: true,
        mode: "admin",
        companyId: null,
        employeeId: null,
        redirectTo: adminViewRedirectPath("admin"),
      });
      response.headers.append("set-cookie", clearAdminViewCookie(request));
      return response;
    }

    if (mode === "public") {
      const response = viewerJson({
        ok: true,
        mode: "public",
        companyId: null,
        employeeId: null,
        redirectTo: adminViewRedirectPath("public"),
      });
      response.headers.append(
        "set-cookie",
        createAdminViewCookie(request, { mode: "public", companyId: null, employeeId: null, sub: admin.sub }),
      );
      return response;
    }

    const existing = readAdminViewCookie(request);
    const existingForSub = existing && existing.sub === admin.sub ? existing : null;

    let companyId =
      "companyId" in body
        ? parseOptionalId(body.companyId, "companyId")
        : existingForSub?.companyId ?? null;

    if (companyId != null) {
      const exists = (
        await sql<{ id: number }>("select id from companies where id = $1 and deleted_at is null limit 1", [companyId])
      )[0];
      if (!exists) throw new HttpError(404, "Company not found.");
    } else {
      const resolved = await resolveAdminViewCompany(admin.sub, admin.email, null, mode === "employee");
      companyId = resolved?.id ?? null;
    }

    let employeeId: number | null = null;
    if (mode === "employee" && companyId != null) {
      const requestedEmployeeId =
        "employeeId" in body
          ? parseOptionalId(body.employeeId, "employeeId")
          : existingForSub && existingForSub.companyId === companyId
            ? existingForSub.employeeId
            : null;

      if (requestedEmployeeId != null) {
        const emp = (
          await sql<{ id: number }>(
            "select id from employees where id = $1 and company_id = $2 limit 1",
            [requestedEmployeeId, companyId],
          )
        )[0];
        if (!emp) throw new HttpError(404, "Employee not found in that company.");
        employeeId = Number(emp.id);
      } else {
        const resolvedEmp = await resolveAdminViewEmployee(companyId, admin.email, null);
        employeeId = resolvedEmp?.id ?? null;
      }
    }

    const response = viewerJson({
      ok: true,
      mode,
      companyId,
      employeeId,
      redirectTo: adminViewRedirectPath(mode),
    });
    response.headers.append(
      "set-cookie",
      createAdminViewCookie(request, { mode, companyId, employeeId, sub: admin.sub }),
    );
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
