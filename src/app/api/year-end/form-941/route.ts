import { requireManager, viewerJson } from "@/lib/access";
import { requireStepUp } from "@/lib/step-up";
import { calculateForm941, form941Csv } from "@/lib/year-end";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const url = new URL(request.url);
    const yearParam = url.searchParams.get("year") ?? "";
    const quarterParam = url.searchParams.get("quarter") ?? "";
    if (!/^\d{4}$/.test(yearParam)) throw new HttpError(400, "Year must be a four-digit year.");
    const quarterNum = Number(quarterParam);
    if (quarterNum !== 1 && quarterNum !== 2 && quarterNum !== 3 && quarterNum !== 4) {
      throw new HttpError(400, "Quarter must be 1, 2, 3, or 4.");
    }
    const year = Number(yearParam);
    if (url.searchParams.get("format") === "pdf") {
      const { form941Pdf } = await import("@/lib/tax-forms-pdf");
      const { pdfResponse } = await import("@/lib/pdf");
      const worksheet = await calculateForm941(manager.companyId, year, quarterNum);
      return pdfResponse(`form-941-${year}-Q${quarterNum}.pdf`, form941Pdf(worksheet, manager.companyName));
    }
    if (url.searchParams.get("format") === "csv") {
      const csv = await form941Csv(manager.companyId, year, quarterNum);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="form-941-${year}-Q${quarterNum}.csv"`,
          "cache-control": "no-store",
        },
      });
    }
    const worksheet = await calculateForm941(manager.companyId, year, quarterNum);
    return viewerJson({ worksheet });
  } catch (error) {
    return jsonError(error);
  }
}
