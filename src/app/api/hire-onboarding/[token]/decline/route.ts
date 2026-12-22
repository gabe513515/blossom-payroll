import { declineOffer } from "@/lib/offers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "onboarding-decline"), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const body = asRecord(await request.json().catch(() => ({})));
    return Response.json(await declineOffer(token, body.reason), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
