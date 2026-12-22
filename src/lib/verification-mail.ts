import { AUTH_EMAIL_UNAVAILABLE, allowAuthPreviewFallback } from "./auth-preview";
import { appBaseUrl, escapeHtml } from "./email-template";
import { mailConfigured, sendMail, type MailResult } from "./mail";
import { appOrigin } from "./session";
import { HttpError } from "./validate";

export function verificationBaseUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const canonical = appBaseUrl();
  if (canonical) return canonical;
  return appOrigin(request);
}

export function verificationUrl(request: Request, token: string): string {
  return `${verificationBaseUrl(request)}/verify?token=${encodeURIComponent(token)}`;
}

export async function sendVerificationEmail(
  request: Request,
  email: string,
  token: string,
  code: string,
): Promise<{ mailed: MailResult; previewUrl: string | null; previewCode: string | null; verifyUrl: string }> {
  const verifyUrl = verificationUrl(request, token);
  const safeUrl = escapeHtml(verifyUrl);
  const safeCode = escapeHtml(code);
  const mailed = await sendMail({
    to: email,
    subject: "Confirm your Blossom Payroll email",
    text: [
      "Welcome to Blossom Payroll.",
      "",
      "Confirm this email to open your company workspace.",
      "",
      `Your confirmation code is ${code}`,
      "",
      "Enter that 6-digit code on the confirmation screen, or use this link:",
      verifyUrl,
      "",
      "This code and link expire in 2 days.",
      "If you did not create a Blossom Payroll account, you can ignore this email.",
    ].join("\n"),
    html: `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;color:#10233f;">Welcome to Blossom Payroll. Confirm this email to open your company workspace.</p>
<p style="margin:0 0 8px;font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#5b6b82;font-weight:700;">Your confirmation code</p>
<p style="margin:0 0 24px;font-size:40px;line-height:1.15;letter-spacing:0.28em;font-weight:700;color:#0d3f8f;font-family:Arial,Helvetica,sans-serif;">${safeCode}</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:#10233f;">Enter the code on the confirmation screen, or tap the button below.</p>
<p style="margin:0 0 24px;"><a href="${safeUrl}" style="display:inline-block;background:#1a6fe0;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;line-height:1.2;padding:14px 28px;border-radius:999px;">Confirm my email</a></p>
<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#5b6b82;">If the button does not work, copy and paste this link into your browser:</p>
<p style="margin:0 0 20px;font-size:13px;line-height:1.6;word-break:break-all;"><a href="${safeUrl}" style="color:#1a6fe0;">${safeUrl}</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#5b6b82;">This code and link expire in 2 days. If you did not create a Blossom Payroll account, you can ignore this email.</p>`,
  });
  const undelivered = mailed.status !== "sent" || !mailConfigured();
  if (undelivered && !allowAuthPreviewFallback()) {
    throw new HttpError(503, AUTH_EMAIL_UNAVAILABLE);
  }
  const preview = undelivered && allowAuthPreviewFallback();
  return {
    mailed,
    previewUrl: preview ? verifyUrl : null,
    previewCode: preview ? code : null,
    verifyUrl,
  };
}
