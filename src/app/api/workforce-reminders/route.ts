import { requireManager, viewerJson } from "@/lib/access";
import { detectWorkforceReminders, listRecentWorkforceReminders } from "@/lib/workforce-reminders";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const [active, recent] = await Promise.all([
      detectWorkforceReminders({ companyId: manager.companyId }),
      listRecentWorkforceReminders(manager.companyId, 50),
    ]);
    return viewerJson({ active, recent });
  } catch (error) {
    return jsonError(error);
  }
}
