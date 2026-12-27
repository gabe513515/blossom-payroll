import { requireHiring, requireManager, viewerJson } from "@/lib/access";
import { exportNewHireReport, listNewHireQueue, workersCompExport } from "@/lib/new-hire";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireHiring(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    if (url.searchParams.get("export") === "workers-comp") {
      const manager = await requireManager(request);
      if (manager instanceof Response) return manager;
      const year = Number(url.searchParams.get("year") ?? new Date().getUTCFullYear());
      const csv = await workersCompExport(manager.companyId, year);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="workers-comp-${year}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    if (url.searchParams.get("export") === "1") {
      const csv = await exportNewHireReport(viewer.companyId, url.searchParams.get("state") ?? "");
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="new-hire-report.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    return viewerJson({ queue: await listNewHireQueue(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
