import { requireManager, viewerJson } from "@/lib/access";
import { calculateForm940, form940Csv } from "@/lib/year-end";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const yearParam = url.searchParams.get("year") ?? "";
    if (!/^\d{4}$/.test(yearParam)) throw new HttpError(400, "Year must be a four-digit year.");
    const year = Number(yearParam);
    if (url.searchParams.get("format") === "csv") {
      const csv = await form940Csv(manager.companyId, year);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="form-940-${year}.csv"`,
          "cache-control": "no-store",
        },
      });
    }
    const worksheet = await calculateForm940(manager.companyId, year);
    return viewerJson({ worksheet });
  } catch (error) {
    return jsonError(error);
  }
}
