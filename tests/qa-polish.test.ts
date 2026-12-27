import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { clampFeedbackPosition, FEEDBACK_EDGE_MARGIN } from "../src/lib/feedback-position";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

describe("QA polish pass", () => {
  it("keeps a dragged feedback button above the mobile app tab bar", () => {
    const viewport = { width: 375, height: 812 };
    const button = { width: 48, height: 48 };
    const navHeight = 65;
    const clamped = clampFeedbackPosition(
      { x: 300, y: 790 },
      viewport,
      button,
      FEEDBACK_EDGE_MARGIN,
      navHeight + FEEDBACK_EDGE_MARGIN,
    );
    assert.ok(clamped.y + button.height <= viewport.height - navHeight, `button bottom ${clamped.y + button.height}`);
    // Without an inset the old behavior is unchanged.
    assert.deepEqual(clampFeedbackPosition({ x: 300, y: 790 }, viewport, button), { x: 300, y: 752 });
  });

  it("keeps a persistent left navigation rail and the feedback launcher", async () => {
    const box = await read("src/components/FeedbackBox.tsx");
    const shell = await read("src/components/AppShell.tsx");
    assert.match(shell, /data-app-side-nav/);
    assert.doesNotMatch(shell, /data-app-bottom-nav/);
    assert.match(box, /data-app-bottom-nav/);
    assert.match(box, /bottom-\[calc\(5\.25rem\+env\(safe-area-inset-bottom\)\)\] lg:bottom-5/);
    // The blue draggable launcher shows the word "Feedback" on desktop and phones.
    assert.match(box, /<span className="max-sm:hidden">Feedback<\/span>/);
    assert.doesNotMatch(box, /hideLauncher/);
  });

  it("keeps file upload inputs inside the card on phones", async () => {
    const desk = await read("src/components/DocumentDesk.tsx");
    assert.match(desk, /type="file"[^>]*max-w-full/);
  });

  it("wraps the public marketing nav so every link, including the CTA, stays visible on phones", async () => {
    for (const path of [
      "src/components/LandingPage.tsx",
      "src/components/PosPublicPage.tsx",
      "src/components/TemplatesPublicPage.tsx",
    ]) {
      const source = await read(path);
      assert.doesNotMatch(source, /<nav className="grid grid-cols-2/);
      assert.match(source, /<nav aria-label="Site" className="flex flex-wrap gap-2/);
      assert.doesNotMatch(source, /overflow-x-auto px-4 pb-1/);
    }
  });

  it("keeps the /compare cards inside the phone viewport so tables scroll instead of clipping", async () => {
    const desk = await read("src/components/CompareDesk.tsx");
    assert.match(desk, /grid min-w-0 gap-8 \[&>\*\]:min-w-0/);
    assert.match(desk, /Swipe the table sideways/);
  });

  it("keeps the public phone number on one line", async () => {
    for (const path of ["src/app/calculator/page.tsx", "src/app/compare/page.tsx", "src/app/trust/page.tsx"]) {
      const source = await read(path);
      assert.match(source, /tel:4329945563" className="whitespace-nowrap/);
    }
  });

  it("still keeps the private promo code and legal disclosures intact", async () => {
    for (const path of [
      "src/components/LandingPage.tsx",
      "src/components/PublicFooter.tsx",
      "src/components/CompareDesk.tsx",
      "src/components/PosPublicPage.tsx",
      "src/components/TemplatesPublicPage.tsx",
      "src/components/SignInScreen.tsx",
      "src/app/terms/page.tsx",
      "src/app/privacy/page.tsx",
      "src/app/trust/page.tsx",
    ]) {
      const source = await read(path);
      assert.doesNotMatch(source.toUpperCase(), /FIRSTMONTH/, path);
    }
    const footer = await read("src/components/PublicFooter.tsx");
    assert.match(footer, /FOOTER_DISCLAIMER/);
    assert.match(footer, /432-994-5563/);
    const disclosures = await read("src/lib/legal-disclosures.ts");
    assert.match(disclosures, /What Blossom Payroll does today, and what comes later|does today/);
  });
});

describe("POS business-day dates", () => {
  it("keeps evening Central sales on the day they happened instead of the UTC date", async () => {
    const { businessDateOf } = await import("../src/lib/dates");
    // 6:30 PM CST on Dec 23 is 00:30 UTC on Dec 24.
    assert.equal(businessDateOf("2026-12-24 00:30:00"), "2026-12-23");
    assert.equal(businessDateOf("2026-12-24T00:30:00.000Z"), "2026-12-23");
    assert.equal(businessDateOf("2026-12-24 00:30:00+00"), "2026-12-23");
    // 6:30 PM CDT (summer) is 23:30 UTC the same day.
    assert.equal(businessDateOf("2026-07-02 23:30:00"), "2026-07-02");
    assert.equal(businessDateOf("2026-07-03 04:30:00"), "2026-07-02");
    assert.equal(businessDateOf("2026-12-23 15:00:00"), "2026-12-23");
  });
});

describe("Why Us page and conversion blocks", () => {
  const navFiles = [
    "src/components/LandingPage.tsx",
    "src/components/PosPublicPage.tsx",
    "src/components/TemplatesPublicPage.tsx",
    "src/app/compare/page.tsx",
    "src/app/calculator/page.tsx",
    "src/app/trust/page.tsx",
  ];

  it("puts Why Us first in every public top navigation", async () => {
    for (const path of navFiles) {
      const source = await read(path);
      const navStart = source.indexOf("<nav");
      const nav = source.slice(navStart, source.indexOf("</nav>", navStart));
      const why = nav.indexOf('href="/why-us"');
      assert.ok(why >= 0, path + " missing Why Us");
      const others = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m.index ?? 0);
      assert.equal(why, Math.min(...others), path + " Why Us is not first");
    }
  });

  it("links Why Us from the landing hero, footer, and sitemap", async () => {
    const landing = await read("src/components/LandingPage.tsx");
    assert.ok(landing.split('href="/why-us"').length - 1 >= 2);
    assert.match(await read("src/components/PublicFooter.tsx"), /href="\/why-us"/);
    assert.match(await read("src/app/sitemap.ts"), /\/why-us/);
  });

  it("covers every honest advantage on /why-us with the required phrase", async () => {
    const page = await read("src/app/why-us/page.tsx");
    assert.match(page, /Why spend more when you can pay less with Blossom Payroll\?/);
    for (const needle of [
      "Flat monthly pricing",
      "$0 per-employee fees",
      "$49/mo",
      "$99/mo",
      "$199/mo",
      "All-in-one operations included",
      "Blossom POS",
      "Stripe Terminal",
      "NACHA .ach",
      "voucher",
      "EFTPS",
      "1099-NEC",
      "432-994-5563",
      'href="/calculator"',
      'href="/compare"',
      "CapabilitiesDisclosure",
      "not live yet",
    ]) {
      assert.ok(page.includes(needle), "missing " + needle);
    }
  });

  it("adds the size picker, pillars, FAQ accordion, and mobile sales bar on / and /why-us", async () => {
    for (const path of ["src/components/LandingPage.tsx", "src/app/why-us/page.tsx"]) {
      const source = await read(path);
      for (const needle of ["<BusinessSizePricing", "<EverythingIncludedPillars", "<SmallBusinessFaq", "<MobileStickySalesBar"]) {
        assert.ok(source.includes(needle), path + " missing " + needle);
      }
    }
    assert.match(await read("src/components/LandingPage.tsx"), /Most Popular/);
    const picker = await read("src/components/BusinessSizePricing.tsx");
    for (const label of ["1–15 employees", "16–50 employees", "51+ employees", "Start now", "Call 432-994-5563 for your first month free"]) {
      assert.ok(picker.includes(label), "picker missing " + label);
    }
    const faq = await read("src/lib/small-business-faq.ts");
    for (const q of [
      "How much does Blossom Payroll cost?",
      "How do my employees get paid?",
      "How do payroll taxes work?",
      "Can my employees see pay stubs on their phone?",
      "Can I upgrade or cancel anytime?",
      "How do I get my first month free?",
    ]) {
      assert.ok(faq.includes(q), "faq missing " + q);
    }
    assert.match(faq, /does not move money from your bank automatically yet/);
    assert.match(await read("src/components/SmallBusinessFaq.tsx"), /<details/);
    const bar = await read("src/components/MobileStickySalesBar.tsx");
    assert.match(bar, /data-mobile-sales-bar/);
    assert.match(bar, /sm:hidden/);
    assert.match(bar, /tel:4329945563/);
    assert.match(await read("src/components/FeedbackBox.tsx"), /data-mobile-sales-bar/);
  });

  it("never exposes the private promo code or invents reviews on new public content", async () => {
    for (const path of [
      "src/app/why-us/page.tsx",
      "src/components/BusinessSizePricing.tsx",
      "src/components/SmallBusinessFaq.tsx",
      "src/lib/small-business-faq.ts",
      "src/components/MobileStickySalesBar.tsx",
      "src/components/EverythingIncludedPillars.tsx",
      "src/components/LandingPage.tsx",
    ]) {
      const source = await read(path);
      assert.doesNotMatch(source.toUpperCase(), /FIRSTMONTH/, path);
      assert.doesNotMatch(source, /star rating|★★|aggregateRating|customers trust|\d[\d,]*\+? (happy )?(customers|businesses) /i, path);
    }
  });

  it("adds the switching steps, industry grid, and setup help banner on / and /why-us", async () => {
    for (const path of ["src/components/LandingPage.tsx", "src/app/why-us/page.tsx"]) {
      const source = await read(path);
      for (const needle of ["<SwitchingSteps", "<IndustryGrid", "<SetupHelpBanner"]) {
        assert.ok(source.includes(needle), path + " missing " + needle);
      }
    }
    const blocks = await read("src/components/ConversionBlocks.tsx");
    for (const needle of [
      "Create your company",
      "Add your team & hours",
      "Run payroll in minutes",
      "no per-run fees and no setup fees",
      "Restaurants & Cafes",
      "Retail & Shops",
      "Salons, Barbershops & Services",
      "Contractors & Trades",
      "Free hands-on setup help",
      "432-994-5563",
    ]) {
      assert.ok(blocks.includes(needle), "blocks missing " + needle);
    }
    assert.doesNotMatch(blocks.toUpperCase(), /FIRSTMONTH/);
  });
});
