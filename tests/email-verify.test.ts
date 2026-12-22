import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getMe } from "../src/app/api/me/route";
import { POST as signup } from "../src/app/api/auth/signup/route";
import { GET as verifyGet, POST as verifyPost } from "../src/app/api/auth/verify/route";
import { latestMailTo } from "../src/lib/mail-outbox";
import { sql } from "../src/lib/db";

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

function cookieFrom(response: Response): string {
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function startSignup(email: string, ip: string) {
  const response = await signup(
    jsonRequest(
      "https://blossompayroll.com/api/auth/signup",
      { name: "Verify Owner", email, password: "correct-horse-battery", termsAccepted: true },
      ip,
    ),
  );
  assert.equal(response.status, 201);
  const body = (await response.json()) as { previewUrl?: string | null; previewCode?: string | null };
  const stored = await latestMailTo(email);
  assert.ok(stored);
  const token = new URL(body.previewUrl ?? "").searchParams.get("token") ?? "";
  const code = body.previewCode ?? stored?.body.match(/Your confirmation code is (\d{6})/)?.[1] ?? "";
  assert.match(token, /\S+/);
  assert.match(code, /^\d{6}$/);
  return { cookie: cookieFrom(response), token, code };
}

describe("bulletproof email verification", () => {
  it("does not consume a confirmation token on GET, including scanner-style requests", async () => {
    const email = `scan-${Date.now()}@example.com`;
    const { token } = await startSignup(email, "203.0.113.40");

    const scanned = await verifyGet(new Request(`https://blossompayroll.com/api/auth/verify?token=${encodeURIComponent(token)}`));
    assert.equal(scanned.status, 302);
    assert.match(scanned.headers.get("location") ?? "", /\/verify\?token=/);

    const stillPending = await sql<{ email_verified: boolean | number; verify_token_hash: string | null }>(
      "select email_verified, verify_token_hash from password_accounts where email = $1",
      [email],
    );
    assert.equal(Boolean(stillPending[0]?.email_verified), false);
    assert.ok(stillPending[0]?.verify_token_hash);

    const confirmed = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { token }, "203.0.113.41"),
    );
    assert.equal(confirmed.status, 200);
    const confirmedBody = (await confirmed.json()) as { ok?: boolean; emailVerified?: boolean };
    assert.equal(confirmedBody.ok, true);
    assert.equal(confirmedBody.emailVerified, true);
    assert.ok(cookieFrom(confirmed));

    const verified = await sql<{ email_verified: boolean | number }>(
      "select email_verified from password_accounts where email = $1",
      [email],
    );
    assert.equal(Boolean(verified[0]?.email_verified), true);
  });

  it("accepts the 6-digit code and rejects a wrong code", async () => {
    const email = `code-${Date.now()}@example.com`;
    const { cookie, code } = await startSignup(email, "203.0.113.50");

    const wrongCode = code === "000000" ? "000001" : "000000";
    const wrong = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { email, code: wrongCode }, "203.0.113.51", cookie),
    );
    assert.equal(wrong.status, 400);
    const pending = await sql<{ email_verified: boolean | number }>(
      "select email_verified from password_accounts where email = $1",
      [email],
    );
    assert.equal(Boolean(pending[0]?.email_verified), false);

    const right = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { email, code }, "203.0.113.52", cookie),
    );
    assert.equal(right.status, 200);
    const rightBody = (await right.json()) as { ok?: boolean; emailVerified?: boolean };
    assert.equal(rightBody.ok, true);
    assert.equal(rightBody.emailVerified, true);
  });

  it("treats an already verified token or session as success instead of an error", async () => {
    const email = `already-${Date.now()}@example.com`;
    const { cookie, token, code } = await startSignup(email, "203.0.113.60");

    const first = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { token }, "203.0.113.61"),
    );
    assert.equal(first.status, 200);

    const again = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { token }, "203.0.113.62"),
    );
    assert.equal(again.status, 200);
    const againBody = (await again.json()) as { ok?: boolean; alreadyVerified?: boolean };
    assert.equal(againBody.ok, true);
    assert.equal(againBody.alreadyVerified, true);

    const withSession = await verifyPost(
      jsonRequest("https://blossompayroll.com/api/auth/verify", { email, code }, "203.0.113.63", cookieFrom(first) || cookie),
    );
    assert.equal(withSession.status, 200);
    const sessionBody = (await withSession.json()) as { alreadyVerified?: boolean };
    assert.equal(sessionBody.alreadyVerified, true);
  });

  it("reads live email_verified from the database when the session cookie is stale", async () => {
    const email = `live-${Date.now()}@example.com`;
    const { cookie } = await startSignup(email, "203.0.113.70");

    const before = await getMe(new Request("https://blossompayroll.com/api/me", { headers: { cookie } }));
    assert.equal(before.status, 200);
    const beforeBody = (await before.json()) as { emailVerified?: boolean };
    assert.equal(beforeBody.emailVerified, false);

    await sql("update password_accounts set email_verified = true, company_confirmed = true where email = $1", [email]);

    const after = await getMe(new Request("https://blossompayroll.com/api/me", { headers: { cookie } }));
    assert.equal(after.status, 200);
    const afterBody = (await after.json()) as { emailVerified?: boolean };
    assert.equal(afterBody.emailVerified, true);
  });

  it("lets an unverified signup retry resend instead of a generic password error", async () => {
    const email = `retry-${Date.now()}@example.com`;
    await startSignup(email, "203.0.113.80");
    const retry = await signup(
      jsonRequest(
        "https://blossompayroll.com/api/auth/signup",
        { name: "Verify Owner", email, password: "different-password-1", termsAccepted: true },
        "203.0.113.81",
      ),
    );
    assert.equal(retry.status, 409);
    const body = (await retry.json()) as { error?: string; code?: string };
    assert.equal(body.code, "unverified_account");
    assert.match(body.error ?? "", /unconfirmed account/i);
    assert.doesNotMatch(body.error ?? "", /Email or password is incorrect/);
  });
});
