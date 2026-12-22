import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { POST as signup } from "../src/app/api/auth/signup/route";
import { allowAuthPreviewFallback } from "../src/lib/auth-preview";
import { sendVerificationEmail } from "../src/lib/verification-mail";

function jsonRequest(url: string, body: unknown, ip: string): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("auth preview fallbacks", () => {
  it("keeps preview fallbacks available only in test", () => {
    assert.equal(process.env.NODE_ENV, "test");
    assert.equal(allowAuthPreviewFallback(), true);
  });

  it("returns confirmation preview codes during unit tests when email is not configured", async () => {
    const email = `preview-${Date.now()}@example.com`;
    const response = await signup(
      jsonRequest(
        "https://blossompayroll.com/api/auth/signup",
        { name: "Preview Owner", email, password: "correct-horse-battery", termsAccepted: true },
        "203.0.113.90",
      ),
    );
    assert.equal(response.status, 201);
    const body = (await response.json()) as { previewUrl?: string | null; previewCode?: string | null };
    assert.match(body.previewUrl ?? "", /\/verify\?token=/);
    assert.match(body.previewCode ?? "", /^\d{6}$/);
  });

  it("never returns a password reset link from the forgot-password route outside the test fallback", () => {
    const route = readFileSync("src/app/api/auth/forgot-password/route.ts", "utf8");
    assert.match(route, /allowAuthPreviewFallback/);
    assert.match(route, /AUTH_EMAIL_UNAVAILABLE/);
    assert.match(route, /We couldn't send the email right now|AUTH_EMAIL_UNAVAILABLE/);
    assert.equal(route.includes("previewUrl = resetUrl") && route.includes("allowAuthPreviewFallback()"), true);
  });

  it("does not return a confirmation code when email fails outside test", async () => {
    const env = process.env as Record<string, string | undefined>;
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      await assert.rejects(
        () =>
          sendVerificationEmail(
            new Request("https://blossompayroll.com/api/auth/signup"),
            "owner@example.com",
            "token-value",
            "123456",
          ),
        /We couldn't send the email right now/,
      );
    } finally {
      env.NODE_ENV = previous;
    }
  });
});
