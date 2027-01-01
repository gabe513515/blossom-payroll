import { selfOnboardingState, submitSelfOnboarding } from "@/lib/self-onboarding";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "private, no-store" };

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "self-onboarding"), 40, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const state = await selfOnboardingState(token);
    if (!state) throw new HttpError(404, "This onboarding link is invalid.");
    return Response.json(state, { headers: noStore });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "self-onboarding-submit"), 15, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding submissions. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const body = asRecord(await request.json());
    const clientIp = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
    const result = await submitSelfOnboarding(token, body, { clientIp });
    return Response.json(result, { headers: noStore });
  } catch (error) {
    return jsonError(error);
  }
}
