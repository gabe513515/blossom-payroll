import { requireManager, viewerJson } from "@/lib/access";
import { contractor1099Summary, contractor1099SummaryCsv, CONTRACTOR_1099_THRESHOLD } from "@/lib/year-end";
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
      const csv = await contractor1099SummaryCsv(manager.companyId, year);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="1099-nec-${year}.csv"`,
          "cache-control": "no-store",
        },
      });
    }
    const contractors = await contractor1099Summary(manager.companyId, year);
    return viewerJson({
      year,
      threshold: CONTRACTOR_1099_THRESHOLD,
      contractors,
      flaggedCount: contractors.filter((c) => c.requires1099Nec).length,
    });
  } catch (error) {
    return jsonError(error);
  }
}
