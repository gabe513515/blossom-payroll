import { requireOwner, viewerJson } from "@/lib/access";
import { readCompanyBilling, stripeCheckoutReady, stripeClient } from "@/lib/billing";
import { accountKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin } from "@/lib/session";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    if (!(await rateLimit(accountKey("billing-portal", owner.email), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many billing portal attempts. Try again later.");
    }
    if (!stripeCheckoutReady()) {
      throw new HttpError(
        503,
        "Billing is not configured. Contact support or add STRIPE_SECRET_KEY before this company can open payroll.",
      );
    }
    const stripe = stripeClient();
    if (!stripe) {
      throw new HttpError(
        503,
        "Billing is not configured. Contact support or add STRIPE_SECRET_KEY before this company can open payroll.",
      );
    }
    const billing = await readCompanyBilling(owner.companyId);
    if (!billing.stripeCustomerId) {
      throw new HttpError(400, "Subscribe to a plan before managing billing.");
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: billing.stripeCustomerId,
      return_url: `${appOrigin(request)}/billing`,
    });
    return viewerJson({ url: session.url });
  } catch (error) {
    return jsonError(error);
  }
}
