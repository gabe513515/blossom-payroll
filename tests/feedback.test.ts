import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { POST as submitFeedback } from "../src/app/api/feedback/route";
import { sql } from "../src/lib/db";
import { buildFeedbackEmail, feedbackRecipients, parseFeedbackInput } from "../src/lib/feedback";

const realFetch = globalThis.fetch;

function request(body: unknown, ip = "203.0.113." + Math.floor(Math.random() * 250)) {
  return new Request("https://blossompayroll.com/api/feedback", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://blossompayroll.com", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

describe("review & suggestion box", () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;
  });

  it("always includes Gabriel and Timothy", () => {
    const recipients = feedbackRecipients();
    assert.ok(recipients.includes("gabeespinoza66@gmail.com"));
    assert.ok(recipients.includes("timothygalloway2006@gmail.com"));
  });

  it("escapes message HTML in the email", () => {
    const input = parseFeedbackInput({ message: "<script>alert(1)<\/script> the app is running slow", category: "issue" });
    const email = buildFeedbackEmail(
      input,
      { kind: "visitor", name: "Pat", email: "pat@example.com", role: "", companyId: null, companyName: "" },
      new Date(),
    );
    assert.ok(email.text.includes("the app is running slow"));
    assert.ok(!email.html.includes("<script>"));
    assert.ok(email.html.includes("&lt;script&gt;"));
  });

  it("emails both owners and stores a visitor submission", async () => {
    process.env.RESEND_API_KEY = "test-key";
    const sentTo: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("api.resend.com")) {
        const payload = JSON.parse(String(init?.body)) as { to: string[]; text: string };
        sentTo.push(...payload.to);
        assert.ok(payload.text.includes("the app is running slow"));
        return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
      }
      return realFetch(url as never, init);
    }) as typeof fetch;

    const response = await submitFeedback(
      request({ category: "suggestion", message: "the app is running slow", name: "Visitor Pat", email: "pat@example.com", pageUrl: "https://blossompayroll.com/" }),
    );
    assert.equal(response.status, 201);
    assert.ok(sentTo.includes("gabeespinoza66@gmail.com"));
    assert.ok(sentTo.includes("timothygalloway2006@gmail.com"));
    const rows = await sql<{ message: string; email_status: string; submitter_kind: string }>(
      "select message, email_status, submitter_kind from site_feedback order by id desc limit 1",
    );
    assert.equal(rows[0]?.message, "the app is running slow");
    assert.equal(rows[0]?.email_status, "sent");
    // Local tests run as the simulated dev viewer, so the submission is attributed to that signed-in user.
    assert.equal(rows[0]?.submitter_kind, "signed-in");
  });

  it("rejects an empty message", async () => {
    const response = await submitFeedback(request({ message: "  " }));
    assert.equal(response.status, 400);
  });

  it("silently drops honeypot submissions", async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const response = await submitFeedback(request({ message: "spam spam", website: "http://spam" }));
    assert.equal(response.status, 200);
    assert.equal(called, false);
  });
});
