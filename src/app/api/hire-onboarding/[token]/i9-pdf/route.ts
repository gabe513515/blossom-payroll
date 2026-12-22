import { i9OfficialPdfStatus, loadI9OfficialPdf, saveI9OfficialPdf } from "@/lib/i9-docs";
import { offerByToken } from "@/lib/offers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function openOffer(token: string) {
  const offer = await offerByToken(token);
  if (!offer) throw new HttpError(404, "This onboarding link is invalid.");
  if (offer.expired) throw new HttpError(410, "This onboarding link has expired. Ask the company to resend it.");
  if (!offer.employeeId) throw new HttpError(404, "This onboarding link is invalid.");
  if (!offer.offerSignedAt) throw new HttpError(400, "Sign the offer letter first.");
  return offer as typeof offer & { employeeId: number };
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "onboarding-i9-pdf"), 30, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const offer = await openOffer(token);
    const file = await loadI9OfficialPdf(offer.companyId, offer.employeeId);
    if (!file) throw new HttpError(404, "No official Form I-9 file is on file yet.");
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "content-type": file.mime,
        "content-disposition": `attachment; filename="${file.filename.replace(/"/g, "")}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "onboarding-i9-pdf-upload"), 12, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const offer = await openOffer(token);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a PDF, PNG, or JPG of the official signed Form I-9.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const saved = await saveI9OfficialPdf({
      companyId: offer.companyId,
      employeeId: offer.employeeId,
      filename: file.name,
      declaredType: file.type,
      bytes,
    });
    const status = await i9OfficialPdfStatus(offer.companyId, offer.employeeId);
    return Response.json({ ...saved, ...status }, { status: 201, headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
