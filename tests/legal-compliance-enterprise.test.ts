import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

async function source(rel: string): Promise<string> {
  return readFile(path.join(process.cwd(), rel), "utf8");
}

function plain(text: string): string {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\{" "\}/g, " ")
    .replace(/\s+/g, " ");
}

const CHANGED_SOURCES = [
  "src/app/terms/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/accessibility/page.tsx",
  "src/app/why-us/page.tsx",
  "src/app/my-pay/page.tsx",
  "src/app/onboarding/[token]/page.tsx",
  "src/components/PublicFooter.tsx",
  "src/components/SignInScreen.tsx",
  "src/components/ContractorW9Form.tsx",
  "src/components/BuyerProofBlocks.tsx",
  "src/components/BillingDesk.tsx",
  "src/components/BusinessSizePricing.tsx",
  "src/components/LargeBusinessCallout.tsx",
];

describe("Phase 2 legal compliance and enterprise readiness", () => {
  it("names both co-owners and the statutory citations in the Terms (v4)", async () => {
    const terms = plain(await source("src/app/terms/page.tsx"));
    assert.ok(terms.includes("Version 2026-12-24-v4"));
    for (const phrase of [
      "BLOSSOM PAYROLL, GABRIEL EDUARDO RAFAEL ESPINOZA, AND TIMOTHY GALLOWAY DISCLAIM",
      "Blossom Payroll's, Gabriel Eduardo Rafael Espinoza's, and Timothy Galloway's aggregate liability",
      "Espinoza, Timothy Galloway, and Blossom Payroll",
      "every 2 weeks",
      "26 charges per year",
      "10× the monthly price, saving 2 months",
      "avoid the next billing cycle's charge",
      "IRS Form 8655",
      "Tex. Fin. Code Ch. 152",
      "31 CFR § 1010.100(ff)",
      "NACHA Operating Rules",
      "12 CFR Part 1005",
      "sole ACH Originator",
      "Tex. Lab. Code § 62.003",
      "1099-NEC",
      "15 U.S.C. § 7001",
      "Tex. Bus. & Com. Code Ch. 322",
      "26 CFR § 31.6051-1(j)",
      "Western District of Texas, Midland-Odessa Division",
      "Changes to these terms",
      "Severability:",
      "No waiver:",
      "Entire agreement:",
    ]) {
      assert.ok(terms.includes(phrase), "Terms must include: " + phrase);
    }
    assert.equal(terms.includes("next month's charge"), false);
  });

  it("covers contractor W-9 data, ownership, TDPSA, breach notice, IRS 4557, and children in the Privacy Policy (v4)", async () => {
    const privacy = plain(await source("src/app/privacy/page.tsx"));
    assert.ok(privacy.includes("Version 2026-12-24-v4"));
    for (const phrase of [
      "owned by Gabriel Eduardo Rafael Espinoza and Timothy Galloway",
      "Contractor Form W-9 records",
      "masked last 4 digits",
      "Data ownership and portability",
      "CPA ZIP bundle",
      "Texas Data Privacy and Security Act",
      "Ch. 541",
      "§ 541.002",
      "§ 541.107",
      "we do not sell personal data or sensitive personal data",
      "Data breach notification",
      "§ 521.053",
      "no later than 60 days",
      "at least 250 Texas residents",
      "within 30 days",
      "IRS Publication 4557",
      "SOC 2, ISO 27001, or PCI-DSS",
      "Children's privacy",
      "under 13",
    ]) {
      assert.ok(privacy.includes(phrase), "Privacy must include: " + phrase);
    }
  });

  it("publishes an accessibility statement linked from the footer and listed in the sitemap", async () => {
    const page = plain(await source("src/app/accessibility/page.tsx"));
    for (const phrase of ["Accessibility Statement", "WCAG 2.1 Level AA", "Title III", "432-994-5563", "gabeespinoza66@gmail.com", 'path: "/accessibility"']) {
      assert.ok(page.includes(phrase), "Accessibility page must include: " + phrase);
    }
    assert.ok((await source("src/components/PublicFooter.tsx")).includes('<Link href="/accessibility" className={linkClass}>Accessibility</Link>'));
    assert.ok((await source("src/app/sitemap.ts")).includes("/accessibility"));
    for (const rel of ["src/components/PublicFooter.tsx", "src/components/SignInScreen.tsx"]) {
      assert.ok(plain(await source(rel)).includes("Owned by Gabriel Eduardo Rafael Espinoza & Timothy Galloway"), rel);
    }
  });

  it("shows all four IRS Form W-9 Part II certifications and an e-signature disclosure", async () => {
    const w9 = plain(await source("src/components/ContractorW9Form.tsx"));
    for (const phrase of [
      "The number shown on this form is my correct taxpayer identification number",
      "I am not subject to backup withholding because",
      "I am a U.S. citizen or other U.S. person",
      "The FATCA code(s) entered on this form (if any)",
      "paper IRS Form W-9",
      "E-SIGN Act",
      "Texas Uniform Electronic Transactions Act",
    ]) {
      assert.ok(w9.includes(phrase), "W-9 form must include: " + phrase);
    }
  });

  it("requires a direct deposit ACH authorization on onboarding and shows the electronic W-2 notice in My Pay", async () => {
    const onboarding = plain(await source("src/app/onboarding/[token]/page.tsx"));
    for (const phrase of ["Direct deposit ACH authorization", "as the ACH Originator", "correcting entries", "until you cancel it", "bankEntered && !achAuthorized"]) {
      assert.ok(onboarding.includes(phrase), "Onboarding must include: " + phrase);
    }
    const myPay = plain(await source("src/app/my-pay/page.tsx"));
    assert.ok(myPay.includes("26 CFR § 31.6051-1(j)"));
    assert.ok(myPay.includes("paper copy of your official Form W-2"));
  });

  it("removes guarantee wording and states all three renewal intervals", async () => {
    const proof = await source("src/components/BuyerProofBlocks.tsx");
    assert.ok(proof.includes("Direct founder support: real people answer the phone"));
    assert.equal(/support guarantee/i.test(proof), false);
    assert.ok((await source("src/components/BillingDesk.tsx")).includes("Plans renew monthly, every 2 weeks (26 charges/year), or annually until canceled"));
  });

  it("offers an honest 50+ employee / multi-location path without claiming automated filing", async () => {
    const callout = plain(await source("src/components/LargeBusinessCallout.tsx"));
    for (const phrase of ["50+ employees or multiple locations?", "Flat $199/mo", "unlimited W-2 and 1099 headcount", "NACHA .ach files", "CPA ZIP", "not live today", "432-994-5563"]) {
      assert.ok(callout.includes(phrase), "Callout must include: " + phrase);
    }
    assert.ok((await source("src/components/BusinessSizePricing.tsx")).includes("<LargeBusinessCallout"));
    assert.ok((await source("src/app/why-us/page.tsx")).includes("<LargeBusinessCallout"));
  });

  it("keeps competitor names and the private promo code out of changed sources", async () => {
    const brands = /\b(ADP|Gusto|Paychex|QuickBooks|Intuit|Rippling|Deel|Paycom|Paylocity|Paycor|OnPay)\b/;
    for (const rel of CHANGED_SOURCES) {
      const text = await source(rel);
      assert.equal(brands.test(text), false, rel + " must not name competitors");
      assert.equal(/FIRSTMONTH/i.test(text), false, rel + " must not contain FIRSTMONTH");
    }
  });
});
