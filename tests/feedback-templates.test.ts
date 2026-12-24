import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  clampFeedbackPosition,
  movedBeyondThreshold,
  parseStoredFeedbackPosition,
} from "../src/lib/feedback-position";
import { OPS_TEMPLATES } from "../src/lib/ops-templates";

describe("draggable feedback button", () => {
  it("keeps the button inside the viewport on every edge", () => {
    const viewport = { width: 390, height: 844 };
    const button = { width: 140, height: 48 };
    assert.deepEqual(clampFeedbackPosition({ x: -50, y: -20 }, viewport, button), { x: 12, y: 12 });
    assert.deepEqual(clampFeedbackPosition({ x: 1000, y: 2000 }, viewport, button), { x: 238, y: 784 });
    assert.deepEqual(clampFeedbackPosition({ x: 100, y: 300 }, viewport, button), { x: 100, y: 300 });
  });

  it("re-clamps a saved spot after the window shrinks or rotates", () => {
    const button = { width: 140, height: 48 };
    const saved = { x: 1100, y: 700 };
    assert.deepEqual(clampFeedbackPosition(saved, { width: 844, height: 390 }, button), { x: 692, y: 330 });
  });

  it("treats small movements as a tap and larger ones as a drag", () => {
    assert.equal(movedBeyondThreshold({ x: 10, y: 10 }, { x: 12, y: 13 }), false);
    assert.equal(movedBeyondThreshold({ x: 10, y: 10 }, { x: 20, y: 10 }), true);
  });

  it("ignores corrupt saved positions", () => {
    assert.equal(parseStoredFeedbackPosition(null), null);
    assert.equal(parseStoredFeedbackPosition("nope"), null);
    assert.equal(parseStoredFeedbackPosition('{"x":"a","y":1}'), null);
    assert.deepEqual(parseStoredFeedbackPosition('{"x":12,"y":34}'), { x: 12, y: 34 });
  });

  it("wires pointer dragging, persistence, and resize clamping into the widget", async () => {
    const source = await readFile("src/components/FeedbackBox.tsx", "utf8");
    for (const needle of [
      "onPointerDown={onLauncherPointerDown}",
      "onPointerMove={onLauncherPointerMove}",
      "onPointerUp={finishLauncherDrag}",
      "setPointerCapture",
      "localStorage.setItem(FEEDBACK_POSITION_KEY",
      'window.addEventListener("resize"',
      'touchAction: "none"',
      "cursor-grab",
    ]) {
      assert.ok(source.includes(needle), "missing " + needle);
    }
  });
});

describe("template previews", () => {
  it("shows the real sheet on the public preview page for every template", async () => {
    const page = await readFile("src/components/TemplatesPublicPage.tsx", "utf8");
    assert.ok(page.includes("<TemplateSheet slug={preview.slug} preview />"));
    assert.ok(page.includes('id="template-preview"'));
    assert.ok(page.includes("#template-preview"));
    assert.equal(OPS_TEMPLATES.length, 6);
  });

  it("renders every sheet type and hides company-only tools in preview mode", async () => {
    const sheet = await readFile("src/components/TemplateSheet.tsx", "utf8");
    for (const template of OPS_TEMPLATES) {
      assert.ok(sheet.includes('slug === "' + template.slug + '"'), "sheet missing " + template.slug);
    }
    assert.ok(sheet.includes('slug === "maintenance" && !preview'));
    assert.ok(sheet.includes("Print this preview"));
  });

  it("lets signed-in employees and unpaid companies open template previews", async () => {
    const layout = await readFile("src/app/templates/layout.tsx", "utf8");
    assert.ok(!layout.includes("requireOpsTemplatesPage("));
    const access = await readFile("src/components/AccessProvider.tsx", "utf8");
    assert.ok(access.includes("access.companyId == null && !onTemplates"));
    assert.ok(access.includes("!access.billingActive && !onTemplates"));
    const library = await readFile("src/components/TemplatesLibrary.tsx", "utf8");
    assert.ok(library.includes("Preview template"));
  });
});
