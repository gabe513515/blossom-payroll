import { requireOpsTemplates, viewerJson } from "@/lib/access";
import { businessToday } from "@/lib/dates";
import { maintenanceScheduleCsv } from "@/lib/ops-maintenance";
import {
  createMaintenanceAsset,
  listMaintenanceAssets,
  parseMaintenanceInput,
} from "@/lib/ops-maintenance-store";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireOpsTemplates(request);
    if (viewer instanceof Response) return viewer;
    const today = businessToday();
    const assets = await listMaintenanceAssets(viewer.companyId, today);
    if (new URL(request.url).searchParams.get("export") === "csv") {
      return new Response(maintenanceScheduleCsv(viewer.companyName, assets), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-maintenance-schedule.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    return viewerJson({ companyName: viewer.companyName, today, assets });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireOpsTemplates(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const asset = await createMaintenanceAsset(viewer.companyId, parseMaintenanceInput(body));
    return viewerJson({ asset });
  } catch (error) {
    return jsonError(error);
  }
}
