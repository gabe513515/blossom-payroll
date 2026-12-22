import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BLOSSOM_LOGO_ALT,
  blossomLogoUrl,
  brandedEmailHtml,
  ensureBrandedHtml,
  htmlIncludesLogo,
} from "../src/lib/email-template";
import { sendMail } from "../src/lib/mail";
import { latestMailTo } from "../src/lib/mail-outbox";
import { offerLetterHtml } from "../src/lib/offers";
import { sql } from "../src/lib/db";

describe("branded email templates", () => {
  it("includes the Blossom Payroll logo with an absolute URL, width, and alt text", () => {
    const html = brandedEmailHtml({
      title: "Confirm your email",
      bodyHtml: "<p>Confirm your email.</p>",
    });
    assert.equal(htmlIncludesLogo(html), true);
    assert.match(html, new RegExp(blossomLogoUrl().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(html, /width="72"/);
    assert.match(html, new RegExp(`alt="${BLOSSOM_LOGO_ALT}"`));
    assert.match(blossomLogoUrl(), /^https?:\/\/.+\/blossom-logo\.jpg$/);
  });

  it("adds the logo to offer letter HTML", () => {
    const html = offerLetterHtml(
      {
        companyName: "Sample Employer",
        firstName: "Avery",
        lastName: "Chen",
        role: "Server",
        departmentName: "Front of House",
        payRate: 18,
        payFrequency: "biweekly",
        startDate: "2026-12-28",
        customMessage: "",
      },
      "https://blossompayroll.com/onboarding/example-token",
    );
    assert.equal(htmlIncludesLogo(html), true);
    assert.match(html, /blossom-logo\.jpg/);
    assert.match(html, /alt="Blossom Payroll logo"/);
  });

  it("brands every outgoing email, including text-only messages, and stores the logo in the outbox", async () => {
    await sql("select 1 as ok");
    const branded = ensureBrandedHtml({
      to: "logo-check@example.com",
      subject: "Your Blossom Payroll sign-in code",
      text: "Your code is 123456.",
    });
    assert.equal(htmlIncludesLogo(branded), true);

    await sendMail({
      to: "logo-outbox@example.com",
      subject: "Reset your Blossom Payroll password",
      text: "Reset your password.",
    });
    const stored = await latestMailTo("logo-outbox@example.com");
    assert.ok(stored);
    assert.equal(htmlIncludesLogo(stored?.html ?? ""), true);
    assert.match(stored?.html ?? "", /blossom-logo\.jpg/);
  });
});
