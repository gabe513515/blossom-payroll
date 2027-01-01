import { accountSub, createPasswordAccount } from "@/lib/accounts";
import { normalizeReferralCode, recordReferralSignup } from "@/lib/referrals";
import { mailConfigured } from "@/lib/mail";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { createSessionCookie } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";
import { sendVerificationEmail } from "@/lib/verification-mail";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "signup"), 8, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many accounts were created from this network. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = typeof body.email === "string" ? emailAddress(body.email) : "";
    if (email && !(await rateLimit(accountKey("signup", email), 5, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many accounts were created from this network. Try again later.");
    }
    const { account, verifyToken, verifyCode } = await createPasswordAccount(body);
    const cookieHeader = request.headers.get("cookie") ?? "";
    const cookieMatch = cookieHeader.match(/(?:^|;\s*)blossom_ref=([^;]+)/);
    const refCode = normalizeReferralCode(
      typeof body.referralCode === "string" && body.referralCode.trim()
        ? body.referralCode
        : cookieMatch
          ? decodeURIComponent(cookieMatch[1])
          : "",
    );
    if (refCode) {
      await recordReferralSignup({
        code: refCode,
        referredEmail: account.email,
        referredSub: accountSub(account),
      }).catch(() => undefined);
    }
    let previewUrl: string | null = null;
    let previewCode: string | null = null;
    let mailStatus: "sent" | "preview" | "failed" | null = null;
    if (verifyToken && verifyCode) {
      const sent = await sendVerificationEmail(request, account.email, verifyToken, verifyCode);
      previewUrl = sent.previewUrl;
      previewCode = sent.previewCode;
      mailStatus = sent.mailed.status;
    }
    const response = Response.json(
      {
        ok: true,
        emailVerified: false,
        verificationRequired: true,
        previewUrl,
        previewCode,
        mailConfigured: mailConfigured(),
        mailStatus,
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
    response.headers.append(
      "set-cookie",
      await createSessionCookie(request, {
        sub: accountSub(account),
        email: account.email,
        name: account.name,
        emailVerified: false,
      }),
    );
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
