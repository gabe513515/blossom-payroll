import { accessDenied, requireCompany } from "@/lib/access";
import { pdfResponse } from "@/lib/pdf";
import { buildMyTaxFormPdf } from "@/lib/tax-vault";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ year: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;

    const url = new URL(request.url);
    const requested = url.searchParams.get("employeeId");
    if (requested && Number(requested) !== viewer.employeeId) {
      return accessDenied("You can download only your own tax forms.");
    }
    if (viewer.employeeId == null) {
      return accessDenied("Link your staff record to download your tax forms.");
    }

    const rawYear = (await context.params).year;
    if (!/^\d{4}$/.test(rawYear)) {
      throw new HttpError(400, "Tax year must be a 4-digit year.");
    }
    const year = Number(rawYear);
    const built = await buildMyTaxFormPdf(viewer.companyId, viewer.employeeId, year);
    if (!built) {
      throw new HttpError(404, `No tax summary was found for ${year}.`);
    }
    return pdfResponse(built.filename, built.pdf);
  } catch (error) {
    return jsonError(error);
  }
}
