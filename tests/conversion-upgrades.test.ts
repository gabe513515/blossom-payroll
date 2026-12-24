import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import sitemap from "../src/app/sitemap";
import { metadata as texasMetadata } from "../src/app/texas-small-business-payroll/page";
import { metadata as contractorMetadata } from "../src/app/contractor-1099-payroll/page";
import { evaluatePlanCapacity } from "../src/lib/plan-capacity";
import { canRenderWithoutAccessCheck } from "../src/lib/public-paths";

describe("conversion & revenue upgrades", () => {
  it("evaluates plan capacity thresholds accurately across Starter, Growth, and Scale", () => {
    const okStarter = evaluatePlanCapacity("starter", 11);
    assert.equal(okStarter.status, "ok");
    assert.equal(okStarter.shouldPrompt, false);
    assert.equal(okStarter.remaining, 4);

    const warnStarter = evaluatePlanCapacity("starter", 12);
    assert.equal(warnStarter.status, "approaching");
    assert.equal(warnStarter.shouldPrompt, true);
    assert.equal(warnStarter.percent, 80);
    assert.equal(warnStarter.nextPlan?.tier, "growth");

    const fullStarter = evaluatePlanCapacity("starter", 15);
    assert.equal(fullStarter.status, "at_limit");
    assert.equal(fullStarter.shouldPrompt, true);
    assert.equal(fullStarter.remaining, 0);
    assert.equal(fullStarter.nextPlan?.tier, "growth");

    const warnGrowth = evaluatePlanCapacity("growth", 40);
    assert.equal(warnGrowth.status, "approaching");
    assert.equal(warnGrowth.shouldPrompt, true);
    assert.equal(warnGrowth.nextPlan?.tier, "scale");

    const fullGrowth = evaluatePlanCapacity("growth", 50);
    assert.equal(fullGrowth.status, "at_limit");
    assert.equal(fullGrowth.shouldPrompt, true);
    assert.equal(fullGrowth.nextPlan?.tier, "scale");

    const scale = evaluatePlanCapacity("scale", 250);
    assert.equal(scale.status, "unlimited");
    assert.equal(scale.shouldPrompt, false);
    assert.equal(scale.limit, null);
    assert.equal(scale.nextPlan, null);
  });

  it("embeds interactive 4-tab Sample Workspace Preview with honest illustrative badge on homepage", () => {
    const landing = readFileSync("src/components/LandingPage.tsx", "utf8");
    const preview = readFileSync("src/components/WorkspacePreview.tsx", "utf8");
    assert.equal(landing.includes("<WorkspacePreview />"), true);
    assert.equal(preview.includes("Sample workspace preview — illustrative data"), true);
    assert.equal(preview.includes("Payroll Run"), true);
    assert.equal(preview.includes("Employee Portal"), true);
    assert.equal(preview.includes("Blossom POS"), true);
    assert.equal(preview.includes("Time Clock & Shifts"), true);
    assert.equal(preview.includes("No company setup required for staff"), true);
    assert.equal(preview.includes("NACHA .ach"), true);
    assert.equal(preview.includes("EFTPS"), true);
    assert.equal(preview.toUpperCase().includes("FIRST" + "MONTH"), false);
  });

  it("pre-selects ?plan= server-side on /signup without hydration flash", () => {
    const signupPage = readFileSync("src/app/signup/page.tsx", "utf8");
    const signInScreen = readFileSync("src/components/SignInScreen.tsx", "utf8");
    assert.equal(signupPage.includes("planByTier"), true);
    assert.equal(signupPage.includes("initialPlan={initialPlan}"), true);
    assert.equal(signInScreen.includes('initialPlan?: Plan["tier"] | null'), true);
    assert.equal(signInScreen.includes("data-selected-plan={plan.tier}"), true);
  });

  it("upgrades /calculator with Plan & Annual Savings Card, illustrative disclaimer, and direct CTAs", () => {
    const calc = readFileSync("src/components/SavingsCalculator.tsx", "utf8");
    assert.equal(calc.includes("Recommended Plan &amp; Annual Savings"), true);
    assert.equal(calc.includes("Save 2 months"), true);
    assert.equal(calc.includes("Illustrative estimates of common base-plus-per-employee fee models"), true);
    assert.equal(calc.includes("432-994-5563"), true);
    assert.equal(calc.includes("signupHref(plan, interval, includePos)"), true);
    assert.equal(calc.toUpperCase().includes("FIRST" + "MONTH"), false);
  });

  it("wires PlanCapacityBanner on /directory and /payroll and ReferralShareCard on HomeDashboard", () => {
    const directory = readFileSync("src/app/directory/page.tsx", "utf8");
    const payroll = readFileSync("src/app/payroll/page.tsx", "utf8");
    const dashboard = readFileSync("src/components/HomeDashboard.tsx", "utf8");
    const referral = readFileSync("src/components/ReferralShareCard.tsx", "utf8");
    assert.equal(directory.includes("<PlanCapacityBanner />"), true);
    assert.equal(payroll.includes("<PlanCapacityBanner />"), true);
    assert.equal(dashboard.includes("<ReferralShareCard />"), true);
    assert.equal(referral.includes("Share with a Local Business"), true);
    assert.equal(referral.includes("432-994-5563"), true);
    assert.equal(referral.toUpperCase().includes("FIRST" + "MONTH"), false);
  });

  it("registers /texas-small-business-payroll and /contractor-1099-payroll across SEO metadata, sitemap, middleware, public-paths, and footer", () => {
    for (const [label, meta] of [
      ["texas", texasMetadata],
      ["contractor", contractorMetadata],
    ] as const) {
      const desc = typeof meta.description === "string" ? meta.description : "";
      assert.ok(desc.length >= 130 && desc.length <= 160, `${label} description length ${desc.length} outside 130-160`);
    }

    const texasSrc = readFileSync("src/app/texas-small-business-payroll/page.tsx", "utf8");
    const contractorSrc = readFileSync("src/app/contractor-1099-payroll/page.tsx", "utf8");
    for (const [name, src] of [
      ["texas", texasSrc],
      ["contractor", contractorSrc],
    ] as const) {
      assert.equal(src.includes('"@type": "WebPage"'), true, `${name} missing WebPage JSON-LD`);
      assert.equal(src.includes("FOOTER_DISCLAIMER"), true, `${name} missing disclaimer`);
      assert.equal((src.match(/<h1[\s>]/g) ?? []).length, 1, `${name} must have exactly one h1`);
      assert.equal(src.toUpperCase().includes("FIRST" + "MONTH"), false, `${name} leaked promo code`);
    }

    const urls = sitemap().map((entry) => entry.url);
    const mw = readFileSync("src/middleware.ts", "utf8");
    const footer = readFileSync("src/components/PublicFooter.tsx", "utf8");

    for (const path of ["/texas-small-business-payroll", "/contractor-1099-payroll"]) {
      assert.ok(urls.some((u) => u.endsWith(path)), `sitemap missing ${path}`);
      assert.equal(canRenderWithoutAccessCheck(path), true, `public-paths missing ${path}`);
      assert.equal(mw.includes(`"${path}"`), true, `middleware missing ${path}`);
      assert.equal(footer.includes(`href="${path}"`), true, `PublicFooter missing ${path}`);
    }
  });
});
