import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import { shouldNoIndexPath } from "../src/lib/noindex-paths";

describe("noindex for private signed-in pages", () => {
  const privatePaths = [
    "/admin",
    "/policies",
    "/security",
    "/directory",
    "/directory/12",
    "/corrective-actions",
    "/maintenance",
    "/maintenance/proxy",
    "/payroll",
    "/billing",
    "/schedule",
    "/timesheet-analytics",
    "/timesheets",
    "/clock",
    "/my-hr",
    "/notifications",
    "/my-pay",
    "/pto",
    "/stats",
    "/hiring",
    "/company",
    "/audit",
    "/compliance",
    "/invites",
    "/promotions",
    "/benefits",
    "/clients",
    "/paystubs/5",
    "/onboarding/abc123",
  ];
  const publicPaths = [
    "/",
    "/switch",
    "/why-us",
    "/about",
    "/pricing",
    "/templates",
    "/templates/bin-chart",
    "/calculator",
    "/compare",
    "/trust",
    "/accessibility",
    "/privacy",
    "/terms",
    "/signin",
    "/signup",
    "/pos",
    "/careers/cook",
    "/apply/3",
    "/sitemap.xml",
    "/robots.txt",
  ];

  it("flags private app paths and leaves public marketing paths indexable", () => {
    for (const p of privatePaths) assert.equal(shouldNoIndexPath(p), true, p);
    for (const p of publicPaths) assert.equal(shouldNoIndexPath(p), false, p);
    assert.equal(shouldNoIndexPath("/administrator-guide"), false);
  });

  it("middleware sends X-Robots-Tag: noindex, nofollow only on private paths", () => {
    for (const p of privatePaths) {
      const res = middleware(new NextRequest(`https://blossompayroll.com${p}`));
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow", p);
    }
    for (const p of publicPaths) {
      const res = middleware(new NextRequest(`https://blossompayroll.com${p}`));
      assert.equal(res.headers.get("x-robots-tag"), null, p);
    }
  });
});
