import { requestPasswordReset } from "@/lib/accounts";
import { AUTH_EMAIL_UNAVAILABLE, allowAuthPreviewFallback } from "@/lib/auth-preview";
import { mailConfigured, sendMail } from "@/lib/mail";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin } from "@/lib/session";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "reset"), 8, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many reset requests. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = emailAddress(body.email);
    if (!(await rateLimit(accountKey("reset", email), 5, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many reset requests. Try again later.");
    }
    const result = await requestPasswordReset(email);
    let previewUrl: string | null = null;
    if (result.token) {
      const resetUrl = `${appOrigin(request)}/reset-password?token=${encodeURIComponent(result.token)}`;
      const mailed = await sendMail({
        to: email,
        subject: "Reset your Blossom Payroll password",
        text: `Reset your password: ${resetUrl}\nThis link expires in 2 hours. If you did not ask for a reset, ignore this email.`,
        html: `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#10233f;">Reset your password. This link expires in 2 hours. If you did not ask for a reset, ignore this email.</p><p style="margin:0;"><a href="${resetUrl}" style="color:#1a6fe0;">${resetUrl}</a></p>`,
      });
      if (mailed.status !== "sent" || !mailConfigured()) {
        if (allowAuthPreviewFallback()) previewUrl = resetUrl;
        else throw new HttpError(503, AUTH_EMAIL_UNAVAILABLE);
      }
    }
    return Response.json(
      { ok: true, previewUrl, mailConfigured: mailConfigured() },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
