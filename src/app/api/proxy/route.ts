import { requireCompany, requireManager, runsPayroll, viewerJson } from "@/lib/access";
import { listEmployees } from "@/lib/queries";
import { listProxyGrants, listProxyTargets, saveProxyGrant } from "@/lib/proxy-session";
import { asRecord, HttpError, jsonError, optionalString, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const actorEmployeeId = viewer.proxy?.actorEmployeeId ?? viewer.employeeId;
    const targets = actorEmployeeId == null ? [] : await listProxyTargets(viewer.companyId, actorEmployeeId);
    const canManage = runsPayroll(viewer.role) && !viewer.proxy;
    const employees = canManage
      ? (await listEmployees(viewer.companyId))
          .filter((employee) => employee.status !== "inactive" && employee.status !== "terminated")
          .map((employee) => ({
            id: employee.id,
            name: `${employee.firstName} ${employee.lastName}`.trim(),
            role: employee.role,
            appRole: employee.appRole,
          }))
      : [];
    return viewerJson({
      actingAs: viewer.proxy
        ? {
            name: viewer.proxy.targetName,
            employeeId: viewer.proxy.targetEmployeeId,
            role: viewer.proxy.targetRole,
            scopeNote: viewer.proxy.scopeNote,
            actorName: viewer.proxy.actorName,
          }
        : null,
      current: {
        name: viewer.proxy?.actorName ?? viewer.name,
        employeeId: actorEmployeeId,
        role: viewer.proxy ? "Proxy user" : viewer.role,
      },
      targets,
      canManage,
      grants: canManage ? await listProxyGrants(viewer.companyId) : [],
      employees,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireManager(request);
    if (viewer instanceof Response) return viewer;
    const { requireStepUp } = await import("@/lib/step-up");
    await requireStepUp(request);
    if (viewer.proxy) throw new HttpError(400, "Stop proxying before changing delegate grants.");
    const body = asRecord(await request.json());
    const id = await saveProxyGrant(viewer, {
      actorEmployeeId: requiredId(body.actorEmployeeId, "Delegate"),
      targetEmployeeId: requiredId(body.targetEmployeeId, "Target user"),
      scopeNote: optionalString(body.scopeNote, "Scope note", 300),
      active: body.active !== false && body.active !== "false",
    });
    return viewerJson({ id, grants: await listProxyGrants(viewer.companyId) }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
