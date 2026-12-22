import { appBaseUrl } from "./email-template";
import { mailConfigured, sendMail, type MailResult } from "./mail";
import { appOrigin } from "./session";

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
): Promise<{ mailed: MailResult; previewUrl: string | null; verifyUrl: string }> {
  const verifyUrl = verificationUrl(request, token);
  const mailed = await sendMail({
    to: email,
    subject: "Confirm your Blossom Payroll email",
    text: `Confirm your email to open payroll: ${verifyUrl}`,
    html: `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#10233f;">Confirm your email to open payroll.</p><p style="margin:0;"><a href="${verifyUrl}" style="color:#1a6fe0;">${verifyUrl}</a></p>`,
  });
  const previewUrl = mailed.status !== "sent" || !mailConfigured() ? verifyUrl : null;
  return { mailed, previewUrl, verifyUrl };
}
