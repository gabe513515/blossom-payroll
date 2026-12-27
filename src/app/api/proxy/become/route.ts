import { requireCompany } from "@/lib/access";
import { startProxySession } from "@/lib/proxy-session";
import { asRecord, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const cookie = await startProxySession(request, viewer, requiredId(body.targetEmployeeId, "Target user"));
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store", "set-cookie": cookie } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
