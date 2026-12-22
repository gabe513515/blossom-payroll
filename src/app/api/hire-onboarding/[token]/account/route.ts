import { accountSub, createOnboardingPasswordAccount } from "@/lib/accounts";
import { bindCompanyLogin } from "@/lib/access";
import { markAccountCreated, offerByToken } from "@/lib/offers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { createSessionCookie } from "@/lib/session";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "onboarding-account"), 12, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many onboarding requests. Try again later.");
    }
    const token = decodeURIComponent((await context.params).token);
    const offer = await offerByToken(token);
    if (!offer) throw new HttpError(404, "This onboarding link is invalid.");
    if (offer.expired) throw new HttpError(410, "This onboarding link has expired. Ask the company to resend it.");
    if (!offer.offerSignedAt) throw new HttpError(400, "Sign the offer letter before creating a password.");
    const body = asRecord(await request.json());
    if (typeof body.password !== "string") throw new HttpError(400, "Password is required.");
    const account = await createOnboardingPasswordAccount({
      email: offer.email,
      name: `${offer.firstName} ${offer.lastName}`,
      password: body.password,
      termsAccepted: body.termsAccepted,
    });
    await bindCompanyLogin(account.email, accountSub(account));
    await markAccountCreated(token);
    const response = Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
    response.headers.append(
      "set-cookie",
      await createSessionCookie(request, {
        sub: accountSub(account),
        email: account.email,
        name: account.name,
        emailVerified: true,
      }),
    );
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
