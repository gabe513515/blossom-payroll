import { requireOwner, viewerJson } from "@/lib/access";
import { stripeClient } from "@/lib/billing";
import {
  fulfillPaidCheckoutSession,
  isStripeError,
  logStripeError,
  stripeConfirmUserMessage,
} from "@/lib/checkout";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
    if (!sessionId) throw new HttpError(400, "Checkout session is required.");
    const stripe = stripeClient();
    if (!stripe) {
      throw new HttpError(503, "Billing is not configured. Contact support or add STRIPE_SECRET_KEY.");
    }
    const result = await fulfillPaidCheckoutSession({
      stripe,
      sessionId,
      companyId: owner.companyId,
    });
    return viewerJson(result);
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error);
    logStripeError("Stripe checkout confirm failed", error);
    if (isStripeError(error)) {
      return Response.json({ error: stripeConfirmUserMessage() }, { status: 502 });
    }
    return jsonError(error);
  }
}
