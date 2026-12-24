import { saveOnboardingDetails } from "@/lib/offers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const hops = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
  return (hops[hops.length - 1] ?? request.headers.get("x-real-ip") ?? "").slice(0, 64);
}

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "onboarding-details"), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const body = asRecord(await request.json());
    return Response.json(await saveOnboardingDetails(token, body, { clientIp: clientIp(request) }), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
