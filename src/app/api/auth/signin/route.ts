import { accountSub, signInPasswordAccount } from "@/lib/accounts";
import { assertLoginAllowed, clearLoginFailures, recordLoginFailure } from "@/lib/login-lockout";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { writeSecurityEvent } from "@/lib/security-events";
import { createPendingTwoFactorCookie, createSessionCookie } from "@/lib/session";
import { createLoginChallenge, twoFactorRequired, twoFactorState } from "@/lib/two-factor";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "signin"), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many sign-in attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = typeof body.email === "string" ? emailAddress(body.email) : "";
    if (email && !(await rateLimit(accountKey("signin", email), 8, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many sign-in attempts. Try again later.");
    }
    if (email) await assertLoginAllowed(email);
    let account;
    try {
      account = await signInPasswordAccount(body);
    } catch (error) {
      if (email) {
        await recordLoginFailure(email);
        await writeSecurityEvent({ kind: "failed_login", actorEmail: email, request });
      }
      throw error;
    }
    if (email) await clearLoginFailures(email);
    const state = await twoFactorState(account.id);
    if (twoFactorRequired(state)) {
      const challenge = await createLoginChallenge({
        accountId: account.id,
        sub: accountSub(account),
        email: account.email,
        preferEmail: state.emailEnabled && !state.totpEnabled,
      });
      const response = Response.json(
        {
          ok: true,
          needs2fa: true,
          method: challenge.method,
          previewCode: challenge.previewCode ?? null,
        },
        { headers: { "cache-control": "private, no-store" } },
      );
      response.headers.append(
        "set-cookie",
        await createPendingTwoFactorCookie(request, {
          sub: accountSub(account),
          email: account.email,
          name: account.name,
          emailVerified: account.emailVerified,
          challengeId: challenge.challengeId,
        }),
      );
      return response;
    }
    const response = Response.json(
      { ok: true, emailVerified: account.emailVerified },
      { headers: { "cache-control": "private, no-store" } },
    );
    response.headers.append(
      "set-cookie",
      await createSessionCookie(request, {
        sub: accountSub(account),
        email: account.email,
        name: account.name,
        emailVerified: account.emailVerified,
      }),
    );
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
