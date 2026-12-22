import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as signup } from "../src/app/api/auth/signup/route";
import { POST as resendVerification } from "../src/app/api/auth/resend-verification/route";
import { latestMailTo } from "../src/lib/mail-outbox";
import { htmlIncludesLogo } from "../src/lib/email-template";

function jsonRequest(url: string, body: unknown, ip: string, cookie = ""): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("signup verification email", () => {
  it("sends a branded confirmation link on the public site and resends for unverified accounts", async () => {
    const email = `verify-${Date.now()}@example.com`;
    const first = await signup(
      jsonRequest("https://blossom-payroll.onrender.com/api/auth/signup", { name: "Verify Owner", email, password: "correct-horse-battery", termsAccepted: true }, "203.0.113.10"),
    );
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as { verificationRequired?: boolean; mailStatus?: string; previewUrl?: string | null };
    assert.equal(firstBody.verificationRequired, true);
    assert.ok(firstBody.mailStatus);
    assert.match(firstBody.previewUrl ?? "", /^https:\/\/blossompayroll\.com\/verify\?token=/);

    const stored = await latestMailTo(email);
    assert.ok(stored);
    assert.equal(htmlIncludesLogo(stored?.html ?? ""), true);
    assert.match(stored?.body ?? "", /https:\/\/blossompayroll\.com\/verify\?token=/);
    assert.match(stored?.body ?? "", /Your confirmation code is \d{6}/);
    assert.match(stored?.html ?? "", /Confirm my email/);
    assert.doesNotMatch(stored?.body ?? "", /onrender\.com/);

    const retry = await signup(
      jsonRequest("https://blossom-payroll.onrender.com/api/auth/signup", { name: "Verify Owner", email, password: "correct-horse-battery", termsAccepted: true }, "203.0.113.11"),
    );
    assert.equal(retry.status, 201);
    const retryBody = (await retry.json()) as { verificationRequired?: boolean; mailStatus?: string };
    assert.equal(retryBody.verificationRequired, true);
    assert.ok(retryBody.mailStatus);

    const cookie = first.headers.get("set-cookie")?.split(";")[0] ?? "";
    const resent = await resendVerification(
      jsonRequest("https://blossompayroll.com/api/auth/resend-verification", { email }, "203.0.113.12", cookie),
    );
    assert.equal(resent.status, 200);
    const resentBody = (await resent.json()) as { ok?: boolean; mailStatus?: string };
    assert.equal(resentBody.ok, true);
    assert.ok(resentBody.mailStatus);
  });

  it("still returns 409 when the email is already verified", async () => {
    const email = `verified-${Date.now()}@example.com`;
    const created = await signup(
      jsonRequest("http://127.0.0.1/api/auth/signup", { name: "Verified Owner", email, password: "correct-horse-battery", termsAccepted: true }, "203.0.113.20"),
    );
    assert.equal(created.status, 201);
    const { sql } = await import("../src/lib/db");
    await sql("update password_accounts set email_verified = true, company_confirmed = true where email = $1", [email]);
    const again = await signup(
      jsonRequest("http://127.0.0.1/api/auth/signup", { name: "Verified Owner", email, password: "correct-horse-battery", termsAccepted: true }, "203.0.113.21"),
    );
    assert.equal(again.status, 409);
  });
});
