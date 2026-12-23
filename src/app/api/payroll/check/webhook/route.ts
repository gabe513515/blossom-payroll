import {
  applyCheckWebhookEvent,
  checkWebhookSecretConfigured,
  isCheckConfigured,
  verifyCheckWebhookSignature,
  type CheckWebhookEvent,
} from "@/lib/check-payroll";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isCheckConfigured()) {
    return Response.json({ error: "Check embedded payroll is not configured.", code: "check_not_configured" }, { status: 503 });
  }
  if (!checkWebhookSecretConfigured()) {
    // Without the webhook key we cannot verify the sender, so we refuse to change any status.
    return Response.json(
      { error: "CHECK_WEBHOOK_SECRET is not configured, so Check webhooks are not accepted.", code: "check_webhook_not_configured" },
      { status: 503 },
    );
  }
  const rawBody = await request.text();
  const signature = request.headers.get("check-signature") ?? request.headers.get("x-signature");
  if (!verifyCheckWebhookSignature(rawBody, signature)) {
    return Response.json({ error: "Invalid Check webhook signature." }, { status: 401 });
  }
  let payload: CheckWebhookEvent;
  try {
    payload = rawBody.trim() ? (JSON.parse(rawBody) as CheckWebhookEvent) : {};
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const topic = request.headers.get("check-topic") ?? request.headers.get("x-topic") ?? "";
  try {
    const result = await applyCheckWebhookEvent(payload, topic);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Check webhook failed", error);
    return Response.json({ error: "Could not process the Check webhook." }, { status: 500 });
  }
}
