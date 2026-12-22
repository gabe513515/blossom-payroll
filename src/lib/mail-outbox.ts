import { sql } from "./db";
import type { MailMessage, MailResult } from "./mail";

export type OutboxMessage = {
  id: number;
  recipient: string;
  subject: string;
  body: string;
  html: string;
  status: string;
  provider: string;
  detail: string;
  createdAt: string;
};

export async function recordMail(message: MailMessage, result: MailResult): Promise<void> {
  await sql(
    `insert into mail_outbox (recipient, subject, body, html, status, provider, detail)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [message.to, message.subject, message.text, message.html ?? "", result.status, result.provider, result.detail],
  );
}

export async function latestMailTo(recipient: string): Promise<OutboxMessage | null> {
  const rows = await sql<{
    id: number;
    recipient: string;
    subject: string;
    body: string;
    html: string;
    status: string;
    provider: string;
    detail: string;
    created_at: string;
  }>(
    `select id, recipient, subject, body, html, status, provider, detail, created_at::text as created_at
     from mail_outbox
     where lower(recipient) = $1
     order by id desc
     limit 1`,
    [recipient.trim().toLowerCase()],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    recipient: row.recipient,
    subject: row.subject,
    body: row.body,
    html: row.html,
    status: row.status,
    provider: row.provider,
    detail: row.detail,
    createdAt: row.created_at,
  };
}
