import { isHoneypotTripped } from "@/lib/feedback";
import { deliverLeadConfirmationEmail, deliverLeadEmail, markLeadEmail, parseLeadInput, saveLead } from "@/lib/leads";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = asRecord(
      await request.json().catch(() => {
        throw new HttpError(400, "Expected a JSON object.");
      }),
    );

    // Bots that fill the hidden field get a success response but nothing is sent.
    if (isHoneypotTripped(body)) return Response.json({ ok: true });

    try {
      if (!(await rateLimit(clientKey(request, "site-leads"), 5, 15 * 60 * 1000))) {
        throw new HttpError(429, "You've sent a few requests recently. Please try again in a little while, or call 432-994-5563.");
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // If the rate-limit table is unavailable, still accept the request.
    }

    const input = parseLeadInput(body);
    const submittedAt = new Date();
    const id = await saveLead(input, request.headers.get("user-agent") ?? "");
    const delivery = await deliverLeadEmail(input, submittedAt);
    // Non-blocking confirmation & quick-start email to the prospect.
    await deliverLeadConfirmationEmail(input).catch(() => undefined);

    const status = delivery.failed.length === 0 ? "sent" : delivery.sent.length > 0 ? "partial" : "failed";
    await markLeadEmail(id, status, "sent: " + delivery.sent.join(", ") + "; failed: " + delivery.failed.join(", "));

    if (delivery.sent.length === 0 && id == null) {
      throw new HttpError(502, "We couldn't send your request right now. Please call 432-994-5563 or email gabeespinoza66@gmail.com.");
    }
    return Response.json({ ok: true, emailed: delivery.sent.length > 0 }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
