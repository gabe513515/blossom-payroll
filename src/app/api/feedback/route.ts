import { requireViewer } from "@/lib/access";
import { isSuperAdminViewer } from "@/lib/super-admin";
import {
  deliverFeedbackEmail,
  isHoneypotTripped,
  markFeedbackEmail,
  parseFeedbackInput,
  saveFeedback,
  type FeedbackSubmitter,
} from "@/lib/feedback";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function submitterFor(request: Request, input: { name: string; email: string }): Promise<FeedbackSubmitter> {
  try {
    const viewer = await requireViewer(request);
    if (!(viewer instanceof Response) && viewer.email) {
      return {
        kind: "signed-in",
        name: viewer.name || input.name,
        email: viewer.email,
        role: isSuperAdminViewer(viewer) ? "super-admin" : viewer.role,
        companyId: viewer.companyId,
        companyName: viewer.companyName,
      };
    }
  } catch {
    // Treat lookup failures as a public visitor submission.
  }
  return {
    kind: "visitor",
    name: input.name,
    email: input.email,
    role: "",
    companyId: null,
    companyName: "",
  };
}

export async function POST(request: Request) {
  try {
    const body = asRecord(await request.json().catch(() => {
      throw new HttpError(400, "Expected a JSON object.");
    }));

    // Bots that fill the hidden field get a success response but nothing is sent.
    if (isHoneypotTripped(body)) return Response.json({ ok: true });

    try {
      if (!(await rateLimit(clientKey(request, "site-feedback"), 6, 15 * 60 * 1000))) {
        throw new HttpError(429, "You've sent several messages recently. Please try again in a little while.");
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // If the rate-limit table is unavailable, still accept the submission.
    }

    const input = parseFeedbackInput(body);
    const submitter = await submitterFor(request, input);
    const submittedAt = new Date();
    const id = await saveFeedback(input, submitter, request.headers.get("user-agent") ?? "");
    const delivery = await deliverFeedbackEmail(input, submitter, submittedAt);

    const status = delivery.failed.length === 0 ? "sent" : delivery.sent.length > 0 ? "partial" : "failed";
    await markFeedbackEmail(id, status, "sent: " + delivery.sent.join(", ") + "; failed: " + delivery.failed.join(", "));

    if (delivery.sent.length === 0 && id == null) {
      throw new HttpError(502, "We couldn't deliver your message right now. Please call 432-994-5563 or email gabeespinoza66@gmail.com.");
    }
    return Response.json({ ok: true, emailed: delivery.sent.length > 0 }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
