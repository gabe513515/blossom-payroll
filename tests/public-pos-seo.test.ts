import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { SMALL_BUSINESS_FAQS } from "../src/lib/small-business-faq";
import { PLANS } from "../src/lib/plans";
import { POS_ADDON_PRICE_CENTS } from "../src/lib/pos-billing";
import { posPageKind } from "../src/lib/public-session";
import { publicRedirectLocation } from "../src/lib/public-redirects";
import {
  parseBillInput,
  planPosTotals,
  POS_ADDON_MONTHLY,
  POS_FAQS,
  POS_PUBLIC_DESCRIPTION,
} from "../src/lib/pos-public";
import {
  assertValidJsonLd,
  landingFaqJsonLd,
  landingJsonLd,
  OG_IMAGE_URL,
  posFaqJsonLd,
  posJsonLd,
} from "../src/lib/seo";
import nextConfig from "../next.config";

const PUBLIC_COPY_FILES = [
  "src/components/PosPublicPage.tsx",
  "src/components/PosBillCalculator.tsx",
  "src/components/LandingPage.tsx",
  "src/components/TemplatesPublicPage.tsx",
  "src/components/OpsBonusCallout.tsx",
  "src/lib/pos-public.ts",
  "src/lib/landing-content.ts",
  "src/lib/ops-templates.ts",
  "src/lib/seo.ts",
];

describe("public POS page routing", () => {
  it("shows the public product page when signed out and PosDesk when signed in", () => {
    assert.equal(posPageKind(false), "public");
    assert.equal(posPageKind(true), "desk");
    const page = readFileSync("src/app/pos/page.tsx", "utf8");
    const layout = readFileSync("src/app/pos/layout.tsx", "utf8");
    assert.match(page, /posPageKind/);
    assert.match(page, /PosPublicPage/);
    assert.match(page, /PosDesk/);
    assert.match(layout, /signedIn/);
    assert.match(layout, /requireCompanyPage\("\/pos"\)/);
  });

  it("keeps signed-out /pos public in the access shell", () => {
    const access = readFileSync("src/components/AccessProvider.tsx", "utf8");
    const shell = readFileSync("src/components/AppShell.tsx", "utf8");
    assert.match(access, /canRenderWithoutAccessCheck/);
    assert.match(shell, /canRenderWithoutAccessCheck/);
    const paths = readFileSync("src/lib/public-paths.ts", "utf8");
    assert.match(paths, /"\/pos"/);
  });

  it("keeps signed-out /templates public in the access shell", () => {
    const access = readFileSync("src/components/AccessProvider.tsx", "utf8");
    const shell = readFileSync("src/components/AppShell.tsx", "utf8");
    const page = readFileSync("src/app/templates/page.tsx", "utf8");
    assert.match(access, /canRenderWithoutAccessCheck/);
    assert.match(shell, /canRenderWithoutAccessCheck/);
    const paths = readFileSync("src/lib/public-paths.ts", "utf8");
    assert.match(paths, /"\/templates"/);
    assert.match(page, /TemplatesPublicPage/);
    assert.match(page, /TemplatesLibrary/);
  });
});

describe("robots and sitemap", () => {
  it("allows /pos and lists it in the sitemap", () => {
    const rule = robots().rules;
    const first = Array.isArray(rule) ? rule[0] : rule;
    assert.ok(first);
    const allow = Array.isArray(first.allow) ? first.allow : [first.allow];
    const disallow = Array.isArray(first.disallow) ? first.disallow : [first.disallow];
    assert.equal(allow.includes("/pos"), true);
    assert.equal(disallow.includes("/pos"), false);
    assert.equal(allow.includes("/templates"), true);
    assert.equal(disallow.includes("/templates"), false);
    const urls = sitemap().map((entry) => entry.url);
    assert.equal(urls.includes("https://blossompayroll.com/pos"), true);
    assert.equal(urls.includes("https://blossompayroll.com/templates"), true);
  });
});

describe("public redirects", () => {
  it("sends /pricing to the landing pricing section and /login to /signin, keeping query strings", () => {
    assert.equal(publicRedirectLocation("/pricing", "?utm=1"), "/?utm=1#pricing");
    assert.equal(publicRedirectLocation("/login", "?next=/pos"), "/signin?next=/pos");
    assert.equal(publicRedirectLocation("/pos", ""), null);
  });

  it("declares the same aliases in Next redirects", async () => {
    const redirects = await nextConfig.redirects?.();
    assert.ok(redirects);
    assert.deepEqual(
      redirects.map((item) => [item.source, item.destination]),
      [
        ["/pricing", "/#pricing"],
        ["/login", "/signin"],
      ],
    );
  });
});

describe("JSON-LD", () => {
  it("emits valid Organization, SoftwareApplication, and FAQPage data for the landing page", () => {
    const nodes = landingJsonLd();
    assertValidJsonLd(nodes);
    assert.deepEqual(
      nodes.map((node) => node["@type"]),
      ["Organization", "SoftwareApplication", "FAQPage"],
    );
    const software = nodes[1] as { offers: Array<{ price: string; name: string }> };
    const offers = software.offers;
    assert.deepEqual(
      offers.map((offer) => offer.price),
      PLANS.map((plan) => plan.monthlyPrice.toFixed(2)),
    );
    const faq = landingFaqJsonLd();
    const questions = faq.mainEntity.map((item) => [item.name, item.acceptedAnswer.text]);
    assert.deepEqual(
      questions,
      SMALL_BUSINESS_FAQS.map((item) => [item.q, item.a]),
    );
  });

  it("emits valid POS SoftwareApplication and FAQPage data matching visible POS FAQ text", () => {
    const nodes = posJsonLd();
    assertValidJsonLd(nodes);
    assert.deepEqual(
      nodes.map((node) => node["@type"]),
      ["SoftwareApplication", "FAQPage"],
    );
    const faq = posFaqJsonLd();
    assert.deepEqual(
      faq.mainEntity.map((item) => [item.name, item.acceptedAnswer.text]),
      POS_FAQS.map((item) => [item.q, item.a]),
    );
    const publicPage = readFileSync("src/components/PosPublicPage.tsx", "utf8");
    for (const item of POS_FAQS) {
      assert.equal(publicPage.includes("POS_FAQS"), true);
      assert.equal(item.a.length > 0, true);
    }
  });

  it("uses an absolute Open Graph image URL", () => {
    assert.equal(OG_IMAGE_URL, "https://blossompayroll.com/og.jpg");
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    assert.equal(layout.includes('content="/og.jpg"'), false);
    assert.equal(layout.includes("twitter:card"), false);
  });
});

describe("public POS copy", () => {
  it("publishes real plan totals and leaves the bill calculator empty", () => {
    assert.equal(POS_ADDON_MONTHLY, POS_ADDON_PRICE_CENTS / 100);
    assert.deepEqual(
      planPosTotals().map((row) => row.total),
      [149, 199, 299],
    );
    assert.equal(parseBillInput(""), null);
    assert.equal(parseBillInput("  "), null);
    const calculator = readFileSync("src/components/PosBillCalculator.tsx", "utf8");
    assert.match(calculator, /useState\(""\)/);
    assert.equal(calculator.includes("Square"), false);
    assert.equal(calculator.includes("Toast"), false);
    assert.equal(calculator.includes("Clover"), false);
  });

  it("describes cash sales and Stripe setup without promo or unlock codes", () => {
    assert.match(POS_PUBLIC_DESCRIPTION, /Cash sales can be recorded/);
    assert.match(POS_PUBLIC_DESCRIPTION, /Card payments require Stripe setup/);
    assert.match(POS_PUBLIC_DESCRIPTION, /Bin Charts/);
    const features = readFileSync("src/lib/pos-public.ts", "utf8");
    const publicPage = readFileSync("src/components/PosPublicPage.tsx", "utf8");
    const landing = readFileSync("src/components/LandingPage.tsx", "utf8");
    const site = readFileSync("src/lib/site.ts", "utf8");
    assert.match(features, /Optional Bin Charts & Food Waste Control/);
    assert.match(features, /your 5 AM bin par is 4 instead of prepping 15 and throwing away 11/);
    assert.match(publicPage, /id="bin-charts"/);
    assert.match(publicPage, /BIN_CHARTS_TITLE/);
    assert.match(landing, /BIN_CHARTS_TITLE/);
    assert.match(landing, /\/pos#bin-charts/);
    assert.match(site, /Bin Charts & Food Waste Control/);
    assert.equal(SMALL_BUSINESS_FAQS.some((item) => item.q.includes("Bin Charts")), true);
    for (const file of PUBLIC_COPY_FILES) {
      const text = readFileSync(file, "utf8");
      assert.equal(/promo/i.test(text), false, file);
      assert.equal(/unlock code/i.test(text), false, file);
      assert.equal(/ADMINKEY/i.test(text), false, file);
    }
  });
});
