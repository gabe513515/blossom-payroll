import { accountSub, createPasswordAccount } from "@/lib/accounts";
import { mailConfigured, sendMail } from "@/lib/mail";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin, createSessionCookie } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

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
    const { account, verifyToken } = await createPasswordAccount(body);
    const verifyUrl = verifyToken ? `${appOrigin(request)}/verify?token=${encodeURIComponent(verifyToken)}` : null;
    let previewUrl: string | null = null;
    if (verifyUrl) {
      const mailed = await sendMail({
        to: account.email,
        subject: "Confirm your Blossom Payroll email",
        text: `Confirm your email to open payroll: ${verifyUrl}`,
        html: `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#10233f;">Confirm your email to open payroll.</p><p style="margin:0;"><a href="${verifyUrl}" style="color:#1a6fe0;">${verifyUrl}</a></p>`,
      });
      if (mailed.status !== "sent" || !mailConfigured()) previewUrl = verifyUrl;
    }
    const response = Response.json(
      {
        ok: true,
        emailVerified: false,
        verificationRequired: true,
        previewUrl,
        mailConfigured: mailConfigured(),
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
