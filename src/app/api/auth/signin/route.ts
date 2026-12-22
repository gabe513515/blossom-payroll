import { accountSub, signInPasswordAccount } from "@/lib/accounts";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { createSessionCookie } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!rateLimit(clientKey(request, "signin"), 20, 15 * 60 * 1000)) {
      throw new HttpError(429, "Too many sign-in attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = typeof body.email === "string" ? emailAddress(body.email) : "";
    if (email && !rateLimit(accountKey("signin", email), 8, 15 * 60 * 1000)) {
      throw new HttpError(429, "Too many sign-in attempts. Try again later.");
    }
    const account = await signInPasswordAccount(body);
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
