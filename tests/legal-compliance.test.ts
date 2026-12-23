import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  CHECK_SETUP_NOTE,
} from "../src/lib/check-payroll";
import {
  FOOTER_DISCLAIMER,
  PAYROLL_RUN_NOTICE,
  TEXAS_FINAL_PAY_NOTICE,
  WELCOME_EMAIL_NOTICE,
} from "../src/lib/legal-disclosures";
import { buildWelcomeEmail } from "../src/lib/welcome-email";
import { PLANS } from "../src/lib/plans";

const PUBLIC_SOURCES = [
  "src/app/page.tsx",
  "src/app/layout.tsx",
  "src/app/terms/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/trust/page.tsx",
  "src/app/compare/page.tsx",
  "src/app/calculator/page.tsx",
  "src/components/LandingPage.tsx",
  "src/components/CompareDesk.tsx",
  "src/components/PosPublicPage.tsx",
  "src/components/PublicFooter.tsx",
  "src/components/CapabilitiesDisclosure.tsx",
  "src/components/SavingsCalculator.tsx",
  "src/lib/landing-content.ts",
  "src/lib/compare-data.ts",
  "src/lib/legal-disclosures.ts",
  "src/lib/seo.ts",
  "src/lib/site.ts",
  "src/lib/welcome-email.ts",
  "src/lib/pos-public.ts",
];

async function source(rel: string): Promise<string> {
  return readFile(path.join(process.cwd(), rel), "utf8");
}

/** Collapse JSX whitespace and entities so phrase checks are stable. */
function plain(text: string): string {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

describe("Legal compliance and honest capability disclosures", () => {
  it("never leaks the private FIRSTMONTH promo code on public pages, footer, or welcome email", async () => {
    for (const rel of PUBLIC_SOURCES) {
      const text = await source(rel);
      assert.equal(/FIRSTMONTH/i.test(text), false, rel + " must not contain FIRSTMONTH");
    }
    const welcome = buildWelcomeEmail({ companyName: "Test Co", plan: PLANS[0], interval: "month", includesPos: false });
    assert.equal(/FIRSTMONTH/i.test(welcome.text + welcome.html + welcome.subject), false);
  });

  it("does not claim security certifications or a registered entity the business does not hold", async () => {
    const falseClaims = [
      /SOC\s*2\s*(Type\s*(I|II|1|2)\s*)?(certified|compliant|audited)/i,
      /(certified|compliant)\s+(with\s+)?SOC\s*2/i,
      /ISO\s*27001\s*(certified|compliant)/i,
      /PCI[\s-]*DSS\s*(certified|compliant|Level\s*1)/i,
      /PCI[\s-]*(certified|compliant)/i,
      /HIPAA\s*(certified|compliant)/i,
      /bank[- ]level\s+(security|encryption)/i,
      /Blossom Payroll,? LLC/i,
      /Blossom Payroll,? Inc/i,
      /licensed money transmitter\b(?!\.|,)/i,
    ];
    for (const rel of PUBLIC_SOURCES) {
      const text = plain(await source(rel));
      for (const claim of falseClaims) {
        assert.equal(claim.test(text), false, rel + " must not match " + claim);
      }
    }
  });

  it("does not present automated direct deposit or tax filing as live today", async () => {
    const overclaims = [
      /automated (ACH )?direct deposit (is )?(included|available now|live)/i,
      /we (file|pay) (your )?payroll taxes/i,
      /Blossom (automatically )?(files|pays|remits) (your )?(payroll )?taxes/i,
      /full[- ]service payroll/i,
      /guaranteed (tax )?compliance/i,
    ];
    for (const rel of PUBLIC_SOURCES) {
      const text = plain(await source(rel));
      for (const claim of overclaims) {
        assert.equal(claim.test(text), false, rel + " must not match " + claim);
      }
    }
  });

  it("states on public marketing pages what is live today and that Check automation is not live yet", async () => {
    for (const rel of [
      "src/components/LandingPage.tsx",
      "src/app/compare/page.tsx",
      "src/app/calculator/page.tsx",
      "src/components/PosPublicPage.tsx",
      "src/app/trust/page.tsx",
    ]) {
      assert.match(await source(rel), /<CapabilitiesDisclosure/, rel + " should show the capability disclosure");
    }
    const disclosure = plain(await source("src/lib/legal-disclosures.ts"));
    assert.match(disclosure, /Not live yet: automated ACH direct deposit and automated IRS and state tax filing/);
    assert.match(disclosure, /2026 federal income tax/);
    assert.match(disclosure, /Form 941 and Form 940 summary worksheets/);
    assert.match(plain(await source("src/components/PublicFooter.tsx")), /FOOTER_DISCLAIMER/);
    assert.match(FOOTER_DISCLAIMER, /not a bank, money transmitter, CPA, or law firm/);
  });

  it("includes payroll-provider legal boundaries in the Terms of Service", async () => {
    const terms = plain(await source("src/app/terms/page.tsx"));
    for (const phrase of [
      "Not legal, tax, or accounting advice",
      "IRS Circular 230",
      "unless and until an authorized embedded payroll and tax-filing partner (Check) is connected and active",
      "Employer of Record (EOR)",
      "Worker classification",
      "FLSA",
      "Texas Payday Law",
      "6 calendar days",
      "new-hire reporting",
      "not a bank, money services business, or money transmitter",
      "does not hold, pool, or custody customer payroll funds",
      "NACHA",
      "KYB",
      "registered limited liability company, corporation, bank, or licensed money transmitter",
    ]) {
      assert.ok(terms.includes(phrase), "Terms must include: " + phrase);
    }
  });

  it("includes PII, security, and recordkeeping disclosures in the Privacy Policy", async () => {
    const privacy = plain(await source("src/app/privacy/page.tsx"));
    for (const phrase of [
      "Social Security number",
      "encrypted in transit with TLS",
      "AES-256-GCM",
      "26 CFR § 31.6001-1",
      "at least 4 years",
      "does not currently hold third-party security certifications such as SOC 2, ISO 27001, or PCI-DSS",
      "embedded payroll partner",
      "We do not sell personal information",
    ]) {
      assert.ok(privacy.includes(phrase), "Privacy Policy must include: " + phrase);
    }
  });

  it("includes employer, money-movement, and certification boundaries on Trust & Compliance", async () => {
    const trust = plain(await source("src/app/trust/page.tsx"));
    for (const phrase of [
      "Not legal, tax, or accounting advice",
      "not an employer of record",
      "Texas Payday Law",
      "new-hire reports",
      "not a bank or money transmitter and does not hold customer payroll funds",
      "NACHA",
      "does not currently hold SOC 2, ISO 27001, or PCI-DSS certifications",
      "26 CFR § 31.6001-1",
    ]) {
      assert.ok(trust.includes(phrase), "Trust page must include: " + phrase);
    }
    for (const href of ["/privacy", "/terms", "/compare", "/calculator", "/signup", "/signin"]) {
      assert.ok(trust.includes('href="' + href + '"'), "Trust page should link to " + href);
    }
  });

  it("keeps in-app employer reminders for payroll runs, Check setup, termination, and welcome email", async () => {
    assert.match(PAYROLL_RUN_NOTICE, /pay your team yourself/);
    assert.match(PAYROLL_RUN_NOTICE, /file and pay payroll taxes/);
    assert.match(TEXAS_FINAL_PAY_NOTICE, /6 calendar days/);
    assert.match(TEXAS_FINAL_PAY_NOTICE, /next regular payday/);
    assert.match(CHECK_SETUP_NOTE, /not active yet/);
    assert.doesNotMatch(CHECK_SETUP_NOTE, /CHECK_API_KEY|CHECK_WEBHOOK_SECRET|Render/);
    assert.match(await source("src/components/CheckPayrollPanel.tsx"), /PAYROLL_RUN_NOTICE/);
    assert.match(await source("src/app/directory/page.tsx"), /TEXAS_FINAL_PAY_NOTICE/);
    assert.match(await source("src/app/directory/[id]/page.tsx"), /TEXAS_FINAL_PAY_NOTICE/);
    assert.match(WELCOME_EMAIL_NOTICE, /not live yet/);
    const welcome = buildWelcomeEmail({ companyName: "Test Co", plan: PLANS[1], interval: "year", includesPos: true });
    assert.ok(welcome.text.includes(WELCOME_EMAIL_NOTICE));
    assert.ok(welcome.html.includes("not live yet"));
  });
});
