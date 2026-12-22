import { issueVerificationToken, passwordAccountByEmail, passwordAccountForSub } from "@/lib/accounts";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { readSession } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";
import { sendVerificationEmail } from "@/lib/verification-mail";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "resend-verification"), 5, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many confirmation emails were requested. Try again later.");
    }
    if (!(await rateLimit(clientKey(request, "resend-verification-burst"), 1, 30 * 1000))) {
      throw new HttpError(429, "Wait 30 seconds before requesting another confirmation email.");
    }

    const session = await readSession(request);
    let bodyEmail = "";
    try {
      const raw = await request.json();
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const body = asRecord(raw);
        if (typeof body.email === "string" && body.email.trim()) bodyEmail = emailAddress(body.email);
      }
    } catch {
      bodyEmail = "";
    }

    const email = (session?.email || bodyEmail).trim().toLowerCase();
    if (!email) throw new HttpError(400, "Sign in or enter the email that needs confirmation.");
    if (!(await rateLimit(accountKey("resend-verification", email), 5, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many confirmation emails were requested. Try again later.");
    }
    if (!(await rateLimit(accountKey("resend-verification-burst", email), 1, 30 * 1000))) {
      throw new HttpError(429, "Wait 30 seconds before requesting another confirmation email.");
    }

    const account = session?.sub.startsWith("password:")
      ? await passwordAccountForSub(session.sub)
      : await passwordAccountByEmail(email);

    if (!account || account.email !== email) {
      return Response.json({ ok: true, mailStatus: "preview" }, { headers: { "cache-control": "private, no-store" } });
    }
    if (account.emailVerified) {
      throw new HttpError(400, "This email is already confirmed.");
    }

    const issued = await issueVerificationToken(account.id);
    const sent = await sendVerificationEmail(request, account.email, issued.verifyToken, issued.verifyCode);
    return Response.json(
      {
        ok: true,
        mailStatus: sent.mailed.status,
        previewUrl: sent.previewUrl,
        previewCode: sent.previewCode,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
