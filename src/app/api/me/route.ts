import { publicViewer, requireViewer, viewerJson } from "@/lib/access";
import { isSuperAdminViewer } from "@/lib/super-admin";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson({ ...publicViewer(viewer), superAdmin: isSuperAdminViewer(viewer) });
  } catch (error) {
    return jsonError(error);
  }
}
