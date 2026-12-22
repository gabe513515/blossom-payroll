import { requireManager, viewerJson } from "@/lib/access";
import { maybeRunAutomaticPayroll, runAutomaticPayrollForAllCompanies } from "@/lib/auto-payroll";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim() || process.env.AUTO_PAYROLL_SECRET?.trim() || "";
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const alt = request.headers.get("x-cron-secret")?.trim() ?? "";
  return bearer === secret || alt === secret;
}

export async function POST(request: Request) {
  try {
    if (cronAuthorized(request)) {
      const results = await runAutomaticPayrollForAllCompanies();
      return Response.json({ ok: true, results });
    }
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const result = await maybeRunAutomaticPayroll(manager.companyId, { sub: manager.sub, email: manager.email });
    return viewerJson({ ok: true, ...result });
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error);
    return jsonError(error);
  }
}
