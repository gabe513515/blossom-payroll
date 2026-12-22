import { accountSub, createPasswordAccount } from "@/lib/accounts";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { createSessionCookie } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!rateLimit(clientKey(request, "signup"), 8, 15 * 60 * 1000)) {
      throw new HttpError(429, "Too many accounts were created from this network. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = typeof body.email === "string" ? emailAddress(body.email) : "";
    if (email && !rateLimit(accountKey("signup", email), 5, 15 * 60 * 1000)) {
      throw new HttpError(429, "Too many accounts were created from this network. Try again later.");
    }
    const { account } = await createPasswordAccount(body);
    const response = Response.json(
      { ok: true },
      { status: 201, headers: { "cache-control": "private, no-store" } },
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
