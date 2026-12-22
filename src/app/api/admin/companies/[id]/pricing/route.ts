import { updateCompanyPricing } from "@/lib/admin-data";
import { dollarsToCents } from "@/lib/billing";
import { viewerJson } from "@/lib/access";
import { requireSuperAdmin } from "@/lib/super-admin";
import { asRecord, HttpError, jsonError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const { id } = await context.params;
    const companyId = Number(id);
    if (!Number.isInteger(companyId) || companyId <= 0) throw new HttpError(400, "Company is invalid.");

    const body = asRecord(await request.json());
    const note = optionalString(body.customPricingNote, "Pricing note", 240);
    let cents: number | null = null;
    if (body.customMonthlyPrice !== null && body.customMonthlyPrice !== undefined && body.customMonthlyPrice !== "") {
      const amount =
        typeof body.customMonthlyPrice === "number"
          ? body.customMonthlyPrice
          : typeof body.customMonthlyPrice === "string"
            ? Number(body.customMonthlyPrice)
            : NaN;
      if (!Number.isFinite(amount) || amount < 0) {
        throw new HttpError(400, "Custom monthly price must be zero or a positive dollar amount.");
      }
      if (amount > 100000) throw new HttpError(400, "Custom monthly price is too high.");
      cents = dollarsToCents(amount);
    }

    const company = await updateCompanyPricing(companyId, cents, cents == null ? "" : note);
    return viewerJson({ company });
  } catch (error) {
    return jsonError(error);
  }
}
