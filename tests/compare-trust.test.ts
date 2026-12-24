import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import sitemap from "../src/app/sitemap";
import {
  blossomCost,
  blossomPlanForHeadcount,
  COMPETITORS,
  estimateCompetitorCost,
} from "../src/lib/compare-data";
import { isPublicPath } from "../src/lib/public-paths";

const BANNED_WORDS = [
  "FIRSTMONTH",
  "unlock",
  "elevate",
  "streamline",
  "seamless",
  "game-changer",
  "revolutionize",
  "supercharge",
  "leverage",
  "delve",
  "empower",
  "—",
];

describe("Compare and Trust public pages", () => {
  it("calculates flat-rate Blossom plans and competitor estimates accurately", () => {
    assert.equal(blossomPlanForHeadcount(1).tier, "starter");
    assert.equal(blossomPlanForHeadcount(15).tier, "starter");
    assert.equal(blossomPlanForHeadcount(16).tier, "growth");
    assert.equal(blossomPlanForHeadcount(50).tier, "growth");
    assert.equal(blossomPlanForHeadcount(51).tier, "scale");

    assert.equal(blossomCost(15, "month"), 49);
    assert.equal(blossomCost(15, "year"), 490);
    assert.equal(blossomCost(40, "month"), 99);
    assert.equal(blossomCost(40, "year"), 990);
    assert.equal(blossomCost(80, "month"), 199);
    assert.equal(blossomCost(80, "year"), 1990);

    const entryTier = COMPETITORS.find((c) => c.id === "entry-tier")!;
    assert.equal(estimateCompetitorCost(entryTier, 15, "month"), 49 + 6 * 15);
    assert.equal(estimateCompetitorCost(entryTier, 15, "year"), (49 + 6 * 15) * 12);
  });

  it("exposes /compare and /trust publicly and includes them in sitemap", () => {
    assert.equal(isPublicPath("/compare"), true);
    assert.equal(isPublicPath("/trust"), true);
    const urls = sitemap().map((item) => item.url);
    assert.ok(urls.some((u) => u.endsWith("/compare")));
    assert.ok(urls.some((u) => u.endsWith("/trust")));
  });

  it("keeps /compare and /trust free of FIRSTMONTH, AI cliches, and em-dashes", async () => {
    const files = [
      "src/lib/compare-data.ts",
      "src/components/CompareDesk.tsx",
      "src/app/compare/page.tsx",
      "src/app/trust/page.tsx",
    ];
    for (const rel of files) {
      const text = await readFile(path.join(process.cwd(), rel), "utf8");
      for (const word of BANNED_WORDS) {
        assert.equal(
          text.toLowerCase().includes(word.toLowerCase()),
          false,
          `${rel} must not contain "${word}"`,
        );
      }
    }
  });
});
