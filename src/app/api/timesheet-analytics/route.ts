import { requireApprover, viewerJson } from "@/lib/access";
import { loadTimesheetAnalytics, type AnalyticsGroupBy } from "@/lib/timesheet-analytics";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const group = url.searchParams.get("groupBy");
    const groupBy: AnalyticsGroupBy = group === "department" || group === "role" ? group : "employee";
    const departmentId = url.searchParams.get("departmentId");
    const worksiteId = url.searchParams.get("worksiteId");
    return viewerJson(
      await loadTimesheetAnalytics(viewer, {
        start: url.searchParams.get("start") ?? undefined,
        end: url.searchParams.get("end") ?? undefined,
        departmentId: departmentId ? Number(departmentId) : null,
        role: url.searchParams.get("role") ?? "",
        worksiteId: worksiteId ? Number(worksiteId) : null,
        groupBy,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
