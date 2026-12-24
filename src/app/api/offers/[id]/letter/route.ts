import { requireHiring, runsPayroll } from "@/lib/access";
import { getOffer, offerLetterText } from "@/lib/offers";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Printable offer letter for the employer, including the recorded e-signature when the candidate accepted. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Offer");
    const offer = await getOffer(manager.companyId, id);
    if (!offer) throw new HttpError(404, "Offer was not found.");
    const showPay = runsPayroll(manager.role);
    const letter = offerLetterText({
      companyName: manager.companyName,
      firstName: offer.firstName,
      lastName: offer.lastName,
      role: offer.role,
      departmentName: offer.departmentName,
      payRate: showPay ? offer.payRate : 0,
      payFrequency: offer.payFrequency,
      startDate: offer.startDate,
      customMessage: offer.customMessage,
    });
    const shown = showPay ? letter : letter.replace(/Pay: \$0\.00 per hour/, "Pay: (hidden for your role)");
    const signature = offer.offerSignedAt
      ? `<section class="sig"><p><strong>Accepted and e-signed by:</strong> ${esc(offer.offerSignature)}</p><p><strong>Signed at:</strong> ${esc(offer.offerSignedAt)} (UTC)</p><p class="muted">Signed electronically with a typed full legal name under the federal E-SIGN Act and the Texas Uniform Electronic Transactions Act.</p></section>`
      : offer.status === "offer_declined"
        ? `<section class="sig"><p><strong>Declined</strong>${offer.declineReason ? `: ${esc(offer.declineReason)}` : ""}</p></section>`
        : `<section class="sig"><p><strong>Candidate signature:</strong> ______________________________ &nbsp; Date: ____________</p><p class="muted">Awaiting e-signature.</p></section>`;
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="robots" content="noindex" />
<title>Offer letter - ${esc(offer.firstName)} ${esc(offer.lastName)}</title>
<style>
  @page { size: letter; margin: 0.75in; }
  body { font-family: Georgia, "Times New Roman", serif; color: #10233f; margin: 32px; }
  pre { white-space: pre-wrap; font: inherit; line-height: 1.6; }
  .sig { margin-top: 28px; border-top: 1px solid #ccc; padding-top: 12px; }
  .muted { color: #5b6d86; font-size: 13px; }
  button { margin-bottom: 20px; padding: 8px 16px; }
  @media print { button { display: none; } body { margin: 0; } }
</style></head>
<body>
<button onclick="window.print()">Print / Save as PDF</button>
<pre>${esc(shown)}</pre>
${signature}
</body></html>`;
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}
