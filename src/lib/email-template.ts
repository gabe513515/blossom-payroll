import { SITE_URL } from "./site";
import type { MailMessage } from "./mail";

export const BLOSSOM_LOGO_PATH = "/blossom-logo.jpg";
export const BLOSSOM_LOGO_ALT = "Blossom Payroll logo";

export function appBaseUrl(): string {
  const configured =
    process.env.APP_BASE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    SITE_URL;
  return configured.replace(/\/+$/, "");
}

export function blossomLogoUrl(): string {
  return `${appBaseUrl()}${BLOSSOM_LOGO_PATH}`;
}

export function emailLogoHeader(): string {
  const logo = escapeHtml(blossomLogoUrl());
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff7fb;border-bottom:1px solid #f0d5e0;">
    <tr>
      <td style="padding:20px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0">
          <tr>
            <td style="vertical-align:middle;padding-right:14px;">
              <img src="${logo}" width="72" height="72" alt="${BLOSSOM_LOGO_ALT}" style="display:block;width:72px;height:72px;border:0;border-radius:16px;background:#fff7fb;" />
            </td>
            <td style="vertical-align:middle;">
              <p style="margin:0;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#b4235a;font-weight:700;">Blossom Payroll</p>
              <p style="margin:4px 0 0;font-size:20px;line-height:1.3;color:#0d3f8f;font-weight:700;">Payroll Services</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

export function brandedEmailHtml(input: { title: string; bodyHtml: string }): string {
  const title = escapeHtml(input.title);
  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f8ff;font-family:Arial,Helvetica,sans-serif;color:#10233f;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8ff;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #d5e4f6;">
            <tr>
              <td>${emailLogoHeader()}</td>
            </tr>
            <tr>
              <td style="padding:28px 32px 32px;">
                <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#0d3f8f;">${title}</h1>
                ${input.bodyHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function textToHtml(text: string): string {
  return `<div style="font-size:15px;line-height:1.7;color:#10233f;">${escapeHtml(text).replace(/\n/g, "<br />")}</div>`;
}

export function htmlIncludesLogo(html: string): boolean {
  return html.includes(BLOSSOM_LOGO_PATH) && html.includes(BLOSSOM_LOGO_ALT);
}

export function ensureBrandedHtml(message: MailMessage): string {
  if (message.html && htmlIncludesLogo(message.html)) return message.html;
  const bodyHtml = message.html?.trim()
    ? message.html
    : textToHtml(message.text);
  return brandedEmailHtml({ title: message.subject, bodyHtml });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
