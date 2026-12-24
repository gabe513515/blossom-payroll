import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import nextConfig from "../next.config";
import manifest from "../src/app/manifest";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { metadata as forgotMetadata } from "../src/app/forgot-password/layout";
import { metadata as resetMetadata } from "../src/app/reset-password/layout";
import { metadata as verifyMetadata } from "../src/app/verify/layout";
import { metadata as employeeMetadata } from "../src/app/employee/page";
import { metadata as midlandMetadata } from "../src/app/midland-odessa-payroll/page";
import { metadata as restaurantMetadata } from "../src/app/restaurant-retail-payroll-pos/page";
import { SITE_DESCRIPTION } from "../src/lib/site";
import { POS_PUBLIC_DESCRIPTION } from "../src/lib/pos-public";

describe("deep audit security, SEO, and PWA polish", () => {
  it("exempts /api/reminders/payroll from middleware origin blocking and keeps public SEO/portal routes public", () => {
    const mw = readFileSync("src/middleware.ts", "utf8");
    assert.match(mw, /"\/api\/reminders\/payroll"/);
    assert.match(mw, /pathname === "\/api\/reminders\/payroll"/);
    for (const p of ["/why-us", "/employee", "/midland-odessa-payroll", "/restaurant-retail-payroll-pos"]) {
      assert.equal(mw.includes(`"${p}"`), true, `missing ${p} in middleware PUBLIC_EXACT`);
    }
  });

  it("does not leak raw database error messages from /api/health", () => {
    const health = readFileSync("src/app/api/health/route.ts", "utf8");
    assert.match(health, /error: "Database unavailable\."/);
    assert.doesNotMatch(health, /error: error instanceof Error \? error\.message/);
  });

  it("sets strict API no-store and noindex headers plus COOP in next.config.ts", async () => {
    const rules = await nextConfig.headers?.();
    assert.ok(rules && rules.length >= 2);
    const rootRule = rules.find((r) => r.source === "/:path*");
    const apiRule = rules.find((r) => r.source === "/api/:path*");
    assert.ok(rootRule);
    assert.ok(apiRule);
    assert.equal(
      rootRule.headers.some((h) => h.key === "Cross-Origin-Opener-Policy" && h.value === "same-origin-allow-popups"),
      true,
    );
    assert.equal(
      apiRule.headers.some((h) => h.key === "Cache-Control" && h.value === "private, no-store"),
      true,
    );
    assert.equal(
      apiRule.headers.some((h) => h.key === "X-Robots-Tag" && h.value === "noindex, nofollow"),
      true,
    );
  });

  it("keeps SEO titles free of duplicate brand suffixes and descriptions concise (<= 165 chars)", () => {
    assert.equal(String(midlandMetadata.title).includes("Blossom Payroll"), false);
    assert.equal(String(restaurantMetadata.title).includes("Blossom Payroll"), false);
    assert.ok(SITE_DESCRIPTION.length >= 80 && SITE_DESCRIPTION.length <= 165, `SITE_DESCRIPTION len=${SITE_DESCRIPTION.length}`);
    assert.ok(POS_PUBLIC_DESCRIPTION.length >= 80 && POS_PUBLIC_DESCRIPTION.length <= 165, `POS_PUBLIC_DESCRIPTION len=${POS_PUBLIC_DESCRIPTION.length}`);
    assert.ok(String(midlandMetadata.description).length <= 165);
    assert.ok(String(restaurantMetadata.description).length <= 165);
  });

  it("resolves sitemap vs noindex conflict on /employee and sets noindex metadata on auth utility pages", () => {
    const urls = sitemap().map((u) => u.url);
    assert.equal(urls.includes("https://blossompayroll.com/employee"), true);
    const empRobots = employeeMetadata.robots as { index?: boolean };
    assert.equal(empRobots?.index, true);

    for (const [name, meta] of [
      ["forgot-password", forgotMetadata],
      ["reset-password", resetMetadata],
      ["verify", verifyMetadata],
    ] as const) {
      assert.ok(meta.title, `${name} missing title`);
      assert.ok(meta.alternates?.canonical, `${name} missing canonical`);
      const r = meta.robots as { index?: boolean };
      assert.equal(r?.index, false, `${name} should be noindex`);
    }
  });

  it("disallows private app routes in robots.txt while keeping public pages allowed", () => {
    const rule = robots().rules;
    const first = Array.isArray(rule) ? rule[0] : rule;
    assert.ok(first);
    const disallow = Array.isArray(first.disallow) ? first.disallow : [first.disallow];
    for (const p of ["/api/", "/dashboard", "/payroll", "/my-pay", "/forgot-password", "/reset-password"]) {
      assert.equal(disallow.includes(p), true, `expected ${p} in robots disallow`);
    }
  });

  it("publishes PWA shortcuts for POS, Payroll, Employee Portal, and Time Clock plus OfflineBanner and Skip link", () => {
    const m = manifest();
    assert.equal(m.id, "/");
    assert.equal(m.display, "standalone");
    assert.ok(Array.isArray(m.shortcuts) && m.shortcuts.length >= 4);
    assert.deepEqual(
      m.shortcuts.map((s) => s.url),
      ["/pos", "/payroll", "/employee", "/clock"],
    );
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    assert.match(layout, /Skip to main content/);
    assert.match(layout, /OfflineBanner/);
  });
});
