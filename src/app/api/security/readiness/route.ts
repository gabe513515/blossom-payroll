import { requireManager, viewerJson } from "@/lib/access";
import { getSecurityReadiness } from "@/lib/security-readiness";
import { readSession } from "@/lib/session";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const session = await readSession(request);
    const snapshot = await getSecurityReadiness({
      companyId: manager.companyId,
      currentSessionId: session?.sid ?? null,
    });
    return viewerJson(snapshot);
  } catch (error) {
    return jsonError(error);
  }
}
