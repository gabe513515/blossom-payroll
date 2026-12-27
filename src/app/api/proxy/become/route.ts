import { requireCompany } from "@/lib/access";
import { startProxySession } from "@/lib/proxy-session";
import { requireStepUp } from "@/lib/step-up";
import { writeSecurityEvent } from "@/lib/security-events";
import { asRecord, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const targetEmployeeId = requiredId(body.targetEmployeeId, "Target user");
    const cookie = await startProxySession(request, viewer, targetEmployeeId);
    await writeSecurityEvent({
      kind: "proxy_session",
      actorEmail: viewer.email,
      request,
      detail: { targetEmployeeId },
    });
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store", "set-cookie": cookie } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
