import { brandedEmailHtml, escapeHtml } from "./email-template";
import { sendMail } from "./mail";
import { sql } from "./db";
import { SITE_URL } from "./site";

export async function sendPaydayEmails(companyId: number, runId: number): Promise<void> {
  const rows = await sql<{
    employee_id: number;
    email: string;
    first_name: string;
    net_pay: string | number;
    period_end: string;
  }>(
    `select e.id as employee_id, e.email, e.first_name, s.net_pay, r.period_end::text as period_end
     from pay_stubs s
     join employees e on e.id = s.employee_id
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and r.id = $2`,
    [companyId, runId],
  );
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (!email) continue;
    const href = `${SITE_URL.replace(/\/+$/, "")}/paystubs/${runId}/${row.employee_id}`;
    const net = Number(row.net_pay).toFixed(2);
    try {
      const result = await sendMail({
        to: email,
        subject: "Your pay stub is ready",
        text: `Hi ${row.first_name},\n\nYour pay stub for this period is ready. Net pay: $${net}.\nOpen your pay stub: ${href}\n`,
        html: brandedEmailHtml({
          title: "Your pay stub is ready",
          bodyHtml: `<p style="margin:0 0 12px;font-size:15px;line-height:1.7;">Hi ${escapeHtml(row.first_name)},</p>
            <p style="margin:0 0 12px;font-size:15px;line-height:1.7;">Your pay stub for this period is ready. Net pay: <strong>$${escapeHtml(net)}</strong>.</p>
            <p style="margin:0;"><a href="${escapeHtml(href)}" style="color:#1a6fe0;">Open your pay stub</a></p>`,
        }),
      });
      if (result.status === "failed") {
        console.error("Payday email failed", { employeeId: row.employee_id, runId, detail: result.detail.slice(0, 180) });
      }
    } catch (error) {
      console.error("Payday email failed", {
        employeeId: row.employee_id,
        runId,
        detail: error instanceof Error ? error.message.slice(0, 180) : "unknown",
      });
    }
  }
}
