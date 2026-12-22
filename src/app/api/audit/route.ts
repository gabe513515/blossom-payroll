import { requireManager, viewerJson } from "@/lib/access";
import { listAudit } from "@/lib/audit";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    return viewerJson({ entries: await listAudit(manager.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
