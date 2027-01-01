import { timingSafeEqual } from "node:crypto";
import { requireSuperAdmin } from "@/lib/super-admin";
import { runBackupAndIntegrityCheck } from "@/lib/system-status";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function hasCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const header = request.headers.get("x-cron-secret")?.trim() ?? "";
  const provided = bearer || header;
  if (!provided) return false;
  const expectedBuf = Buffer.from(secret, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export async function GET(request: Request) {
  try {
    if (!hasCronSecret(request)) {
      const admin = await requireSuperAdmin(request);
      if (admin instanceof Response) return admin;
    }
    const report = await runBackupAndIntegrityCheck();
    return Response.json(report, {
      status: report.ok ? 200 : 503,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}
