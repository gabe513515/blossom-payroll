import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { COMPETITORS, FEATURE_MATRIX } from "../src/lib/compare-data";

// Competitor payroll, HR, and POS brand names must never appear in shipped source,
// so public pages and public JS bundles stay clear of third-party trademarks.
const COMPETITOR_BRANDS = [
  "ADP", "Gusto", "Paychex", "QuickBooks", "Intuit", "Square", "Rippling", "Deel", "Paycom",
  "Paylocity", "Paycor", "OnPay", "SurePayroll", "Homebase", "7shifts", "Toast", "Clover",
  "Lightspeed", "Shopify", "BambooHR", "Workday", "Justworks", "TriNet", "Zenefits", "Wave Payroll",
  "Patriot", "VersaCheck",
];

// Case-sensitive whole-word match so ordinary words ("toast" notifications, "wave" release
// notes, "square" corners) do not trip the check, while brand spellings do.
const BRAND_RE = new RegExp("\\b(" + COMPETITOR_BRANDS.join("|") + ")\\b");

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(tsx?|jsx?|mjs|css|json|txt|xml|webmanifest)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("competitor brand scrub", () => {
  it("ships no competitor payroll or POS brand names in src or public", async () => {
    const files = [...(await walk(path.join(process.cwd(), "src"))), ...(await walk(path.join(process.cwd(), "public")))];
    assert.ok(files.length > 50);
    const hits: string[] = [];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      const m = text.match(BRAND_RE);
      if (m) hits.push(path.relative(process.cwd(), file) + ": " + m[0]);
    }
    assert.deepEqual(hits, []);
  });

  it("uses generic, illustrative labels for every comparison row", () => {
    assert.ok(COMPETITORS.length >= 3);
    for (const row of COMPETITORS) {
      assert.equal(BRAND_RE.test(JSON.stringify(row)), false, row.id);
      assert.match(row.name, /^(Typical per-employee payroll|Traditional enterprise payroll providers|Separate third-party POS systems)/);
      assert.match(row.pricingModel, /Illustrative|Quote only/);
    }
    for (const row of FEATURE_MATRIX) {
      assert.equal(BRAND_RE.test(JSON.stringify(row)), false, row.feature);
    }
  });

  it("labels comparison numbers as illustrative industry estimates", async () => {
    for (const rel of ["src/components/CompareDesk.tsx", "src/app/why-us/page.tsx", "src/components/BusinessSizePricing.tsx"]) {
      const text = await readFile(path.join(process.cwd(), rel), "utf8");
      assert.match(text, /illustrative estimate/i, rel);
    }
  });

  it("shows the not-legal-or-tax-advice disclaimer on public pages and sign-up", async () => {
    const footer = await readFile(path.join(process.cwd(), "src/components/PublicFooter.tsx"), "utf8");
    assert.match(footer, /FOOTER_DISCLAIMER/);
    for (const rel of [
      "src/components/LandingPage.tsx",
      "src/app/why-us/page.tsx",
      "src/app/compare/page.tsx",
      "src/app/calculator/page.tsx",
      "src/components/PosPublicPage.tsx",
      "src/components/TemplatesPublicPage.tsx",
      "src/app/trust/page.tsx",
    ]) {
      const text = await readFile(path.join(process.cwd(), rel), "utf8");
      assert.match(text, /PublicFooter/, rel);
    }
    const signin = await readFile(path.join(process.cwd(), "src/components/SignInScreen.tsx"), "utf8");
    assert.match(signin, /FOOTER_DISCLAIMER/);
  });
});
