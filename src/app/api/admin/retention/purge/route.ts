import { viewerJson } from "@/lib/access";
import { purgeExpiredCompanies } from "@/lib/retention";
import { requireSuperAdmin } from "@/lib/super-admin";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const body = asRecord(await request.json().catch(() => ({})));
    if (body.confirm !== true) throw new HttpError(400, "Confirm the retention purge before deleting expired companies.");
    return viewerJson(await purgeExpiredCompanies({ confirm: true }));
  } catch (error) {
    return jsonError(error);
  }
}
