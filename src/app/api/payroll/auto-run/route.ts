import { timingSafeEqual } from "node:crypto";
import { requireManager, viewerJson } from "@/lib/access";
import { maybeRunAutomaticPayroll, runAutomaticPayrollForAllCompanies } from "@/lib/auto-payroll";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function safeEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Accepts a bearer token or x-cron-secret header matching EITHER configured
 * non-empty secret (CRON_SECRET or AUTO_PAYROLL_SECRET). The daily job sends
 * AUTO_PAYROLL_SECRET, so it must be accepted even when CRON_SECRET is also set.
 */
function cronAuthorized(request: Request): boolean {
  const secrets = [process.env.CRON_SECRET?.trim() ?? "", process.env.AUTO_PAYROLL_SECRET?.trim() ?? ""].filter(
    (value) => value !== "",
  );
  if (secrets.length === 0) return false;
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const alt = request.headers.get("x-cron-secret")?.trim() ?? "";
  let ok = false;
  for (const secret of secrets) {
    // Evaluate every comparison so timing does not reveal which secret matched.
    const bearerOk = safeEqual(bearer, secret);
    const altOk = safeEqual(alt, secret);
    ok = ok || bearerOk || altOk;
  }
  return ok;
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
