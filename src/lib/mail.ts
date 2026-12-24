import { connect as tlsConnect } from "node:tls";
import { connect as netConnect, type Socket } from "node:net";
import { SITE_URL } from "./site";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type MailResult = {
  status: "sent" | "preview" | "failed";
  provider: "resend" | "smtp" | "none";
  detail: string;
  httpStatus?: number;
};

function mailFrom(): string {
  return process.env.MAIL_FROM?.trim() || "Blossom Payroll <noreply@blossompayroll.com>";
}

function mailReplyTo(): string {
  return process.env.MAIL_REPLY_TO?.trim() || process.env.SUPER_ADMIN_EMAIL?.trim() || "";
}

function replyToFor(message: MailMessage): string {
  const replyTo = mailReplyTo();
  if (!replyTo) return "";
  const recipient = message.to.trim().toLowerCase();
  if (replyTo.toLowerCase() === recipient) return "";
  if (extractAddress(replyTo).toLowerCase() === recipient) return "";
  return replyTo;
}

function sanitizeMailLogDetail(detail: string): string {
  return detail
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[url]")
    .replace(/\b(token|password|passwd|secret)=([^&\s]+)/gi, "$1=[redacted]")
    .slice(0, 240);
}

function logMailFailure(result: MailResult): void {
  if (result.status !== "failed") return;
  console.error("Email delivery failed", {
    provider: result.provider,
    httpStatus: result.httpStatus ?? null,
    detail: sanitizeMailLogDetail(result.detail),
  });
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_HOST?.trim());
}

export function canonicalOnboardingUrl(token: string): string {
  return `${SITE_URL.replace(/\/+$/, "")}/onboarding/${token}`;
}

export function canonicalEmployeePortalUrl(): string {
  return `${SITE_URL.replace(/\/+$/, "")}/employee`;
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const { ensureBrandedHtml } = await import("./email-template");
  const branded: MailMessage = { ...message, html: ensureBrandedHtml(message) };
  const result = await deliverMail(branded);
  logMailFailure(result);
  try {
    const { recordMail } = await import("./mail-outbox");
    await recordMail(branded, result);
  } catch {
    // Delivery still succeeds if the outbox table is not migrated yet.
  }
  return result;
}

async function deliverMail(message: MailMessage): Promise<MailResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim() ?? "";
  if (resendKey) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${resendKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: mailFrom(),
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
          ...(replyToFor(message) ? { reply_to: replyToFor(message) } : {}),
        }),
      });
      const raw = await response.text().catch(() => "");
      let parsed: { id?: string; message?: string; error?: string; name?: string } | null = null;
      try {
        parsed = raw ? (JSON.parse(raw) as { id?: string; message?: string; error?: string; name?: string }) : null;
      } catch {
        parsed = null;
      }
      const providerError = parsed?.error || parsed?.message || "";
      if (!response.ok || providerError) {
        return {
          status: "failed",
          provider: "resend",
          httpStatus: response.status,
          detail: (providerError || raw).slice(0, 240) || "Resend could not send the email.",
        };
      }
      console.info("Email sent via Resend", { id: parsed?.id ?? null, subject: message.subject });
      return { status: "sent", provider: "resend", detail: "Offer letter email sent with Resend." };
    } catch (error) {
      return {
        status: "failed",
        provider: "resend",
        detail: error instanceof Error ? error.message : "Resend could not send the email.",
      };
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim() ?? "";
  if (smtpHost) {
    try {
      await sendSmtp(message, smtpHost);
      return { status: "sent", provider: "smtp", detail: "Offer letter email sent with SMTP." };
    } catch (error) {
      return {
        status: "failed",
        provider: "smtp",
        detail: error instanceof Error ? error.message : "SMTP could not send the email.",
      };
    }
  }

  return {
    status: "preview",
    provider: "none",
    detail: "No email provider is configured on this host. The message was saved to the preview outbox. Copy the onboarding link and share it with the new hire.",
  };
}

async function sendSmtp(message: MailMessage, host: string): Promise<void> {
  const port = Number(process.env.SMTP_PORT?.trim() || "587");
  const user = process.env.SMTP_USER?.trim() ?? "";
  const pass = process.env.SMTP_PASS?.trim() ?? "";
  const secure = port === 465 || process.env.SMTP_SECURE === "true";
  const socket = secure ? tlsConnect({ host, port, servername: host }) : netConnect({ host, port });
  const client = new SmtpClient(socket);
  try {
    await client.expect(220);
    await client.command(`EHLO blossompayroll.com`, 250);
    if (!secure && port !== 25) {
      await client.command("STARTTLS", 220);
      const upgraded = tlsConnect({ socket, servername: host });
      client.replace(upgraded);
      await client.expect(undefined, true);
      await client.command(`EHLO blossompayroll.com`, 250);
    }
    if (user) {
      await client.command("AUTH LOGIN", 334);
      await client.command(Buffer.from(user).toString("base64"), 334);
      await client.command(Buffer.from(pass).toString("base64"), 235);
    }
    const fromAddress = extractAddress(mailFrom());
    await client.command(`MAIL FROM:<${fromAddress}>`, 250);
    await client.command(`RCPT TO:<${message.to}>`, 250);
    await client.command("DATA", 354);
    const payload = smtpPayload(message);
    await client.command(payload, 250);
    await client.command("QUIT", 221).catch(() => undefined);
  } finally {
    client.close();
  }
}

function extractAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  return (match?.[1] ?? value).trim();
}

function smtpPayload(message: MailMessage): string {
  const headers = [`From: ${mailFrom()}`, `To: ${message.to}`, `Subject: ${message.subject}`, "MIME-Version: 1.0"];
  const replyTo = replyToFor(message);
  if (replyTo) headers.push(`Reply-To: ${replyTo}`);
  if (!message.html) {
    return [...headers, "Content-Type: text/plain; charset=utf-8", "", message.text.replace(/^\./gm, ".."), "."].join("\r\n");
  }
  const boundary = `blossom-${Date.now().toString(36)}`;
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    message.text.replace(/^\./gm, ".."),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "",
    message.html.replace(/^\./gm, ".."),
    `--${boundary}--`,
    ".",
  ].join("\r\n");
}

class SmtpClient {
  private socket: Socket;
  private buffer = "";
  private waiters: Array<(line: string) => void> = [];

  constructor(socket: Socket) {
    this.socket = socket;
    this.attach(socket);
  }

  replace(socket: Socket) {
    this.socket.removeAllListeners("data");
    this.socket = socket;
    this.buffer = "";
    this.attach(socket);
  }

  close() {
    this.socket.end();
  }

  async command(text: string, expected: number): Promise<string> {
    this.socket.write(`${text}\r\n`);
    return this.expect(expected);
  }

  async expect(expected?: number, skipConnect = false): Promise<string> {
    if (!skipConnect && this.socket.connecting) {
      await new Promise<void>((resolve, reject) => {
        this.socket.once("connect", () => resolve());
        this.socket.once("secureConnect", () => resolve());
        this.socket.once("error", reject);
      });
    }
    const line = await this.readReply();
    const code = Number(line.slice(0, 3));
    if (expected != null && code !== expected) {
      throw new Error(`SMTP expected ${expected} but received: ${line.trim()}`);
    }
    return line;
  }

  private attach(socket: Socket) {
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      this.flush();
    });
  }

  private flush() {
    while (this.waiters.length > 0) {
      const complete = this.takeReply();
      if (!complete) return;
      const waiter = this.waiters.shift();
      waiter?.(complete);
    }
  }

  private takeReply(): string | null {
    const lines = this.buffer.split(/\r?\n/);
    if (lines.length < 2) return null;
    let consumed = 0;
    let last = "";
    for (const line of lines) {
      if (line === "" && consumed === this.buffer.length) break;
      consumed += line.length + (this.buffer[consumed + line.length] === "\r" ? 2 : 1);
      if (/^\d{3} /.test(line)) {
        last = line;
        this.buffer = this.buffer.slice(consumed);
        return last;
      }
      if (!/^\d{3}-/.test(line) && line !== "") {
        last = line;
      }
    }
    return null;
  }

  private readReply(): Promise<string> {
    const ready = this.takeReply();
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("SMTP timed out.")), 15000);
      this.waiters.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
      this.socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }
}
