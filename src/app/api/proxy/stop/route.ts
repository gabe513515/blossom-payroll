import { requireCompany } from "@/lib/access";
import { clearProxyCookie, stopProxySession } from "@/lib/proxy-session";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    await stopProxySession(viewer);
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store", "set-cookie": clearProxyCookie(request) } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
