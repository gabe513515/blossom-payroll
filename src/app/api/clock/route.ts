import { requireCompany, viewerJson } from "@/lib/access";
import { loadClockHome } from "@/lib/clock-home";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson(await loadClockHome(viewer));
  } catch (error) {
    return jsonError(error);
  }
}
