import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { clearCookieHeader, createSessionCookie, PENDING_2FA_COOKIE, readPendingTwoFactor } from "@/lib/session";
import { verifyLoginChallenge } from "@/lib/two-factor";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "2fa"), 12, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many verification attempts. Try again later.");
    }
    const pending = readPendingTwoFactor(request);
    if (!pending) throw new HttpError(401, "Sign in again to enter a verification code.");
    if (!(await rateLimit(accountKey("2fa", pending.email), 8, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many verification attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const code = typeof body.code === "string" ? body.code : "";
    await verifyLoginChallenge(pending.challengeId, code);
    const response = Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
    response.headers.append(
      "set-cookie",
      await createSessionCookie(request, {
        sub: pending.sub,
        email: pending.email,
        name: pending.name,
        emailVerified: pending.emailVerified,
      }),
    );
    response.headers.append("set-cookie", clearCookieHeader(request, PENDING_2FA_COOKIE));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
