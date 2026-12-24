import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as signin } from "../src/app/api/auth/signin/route";
import { GET as listCustom, POST as createCustom } from "../src/app/api/custom-benefits/route";
import { DELETE as deleteCustom, PATCH as updateCustom } from "../src/app/api/custom-benefits/[id]/route";
import { GET as listDocuments, POST as uploadDocument } from "../src/app/api/documents/route";
import { DELETE as deleteDocument, GET as downloadDocument, PATCH as updateDocument } from "../src/app/api/documents/[id]/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { CHANGELOG, latestChangelogEntry, sortedChangelog, type ChangelogEntry } from "../src/lib/changelog";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { shouldNoIndexPath } from "../src/lib/noindex-paths";
import { checkUploadedDocument } from "../src/lib/storage";
import { listJobRoles } from "../src/lib/roles";

const PASSWORD = "correct-horse-battery";

function cookieOf(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

async function signInAs(email: string): Promise<string> {
  const res = await signin(
    new Request("http://127.0.0.1/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
  assert.equal(res.status, 200);
  return cookieOf(res);
}

function jsonReq(method: string, url: string, body: unknown, cookie: string) {
  return new Request(url, { method, headers: { "content-type": "application/json", cookie }, body: body == null ? undefined : JSON.stringify(body) });
}

async function account(email: string, name: string) {
  const { account: acc } = await createPasswordAccount({ name, email, password: PASSWORD, termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [acc.id]);
  return acc;
}

async function addEmployee(companyId: number, email: string) {
  const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId]))[0];
  const roles = await listJobRoles(companyId);
  await sql(
    `insert into employees (company_id, first_name, last_name, role, role_id, department_id, pay_rate, phone, email, hire_date, status, app_role, access_level, pay_frequency)
     values ($1, 'Sam', 'Staff', $2, $3, $4, 18, '432-555-0103', $5, '2026-01-05', 'active', 'employee', 'staff', 'weekly')`,
    [companyId, roles[0].name, roles[0].id, dept.id, email],
  );
}

async function setup() {
  const suffix = Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  const a = { owner: `pnb-a-owner-${suffix}@example.com`, emp: `pnb-a-emp-${suffix}@example.com` };
  const b = { owner: `pnb-b-owner-${suffix}@example.com` };
  const ownerA = await account(a.owner, "Owner A");
  const companyA = await createCompany("Company A", accountSub(ownerA), a.owner, "self", "restaurant", "weekly");
  const ownerB = await account(b.owner, "Owner B");
  const companyB = await createCompany("Company B", accountSub(ownerB), b.owner, "self", "restaurant", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true where id in ($1, $2)", [companyA.id, companyB.id]);
  await account(a.emp, "Employee A");
  await addEmployee(companyA.id, a.emp);
  return {
    companyA: companyA.id,
    companyB: companyB.id,
    ownerA: await signInAs(a.owner),
    ownerB: await signInAs(b.owner),
    empA: await signInAs(a.emp),
  };
}

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "latin1");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("....[Content_Types].xml....word/document.xml....", "latin1")]);

function uploadReq(cookie: string, filename: string, bytes: Buffer, fields: Record<string, string> = {}) {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], filename));
  form.set("category", "handbook");
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return new Request("http://127.0.0.1/api/documents", { method: "POST", headers: { cookie }, body: form });
}

const params = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });

describe("what's new changelog", () => {
  it("lists entries newest first and keeps same-day order", () => {
    const entries: ChangelogEntry[] = [
      { id: "b", date: "2026-12-20", title: "B", items: [] },
      { id: "c", date: "2026-12-24", title: "C", items: [] },
      { id: "d", date: "2026-12-24", title: "D", items: [] },
      { id: "a", date: "2026-12-01", title: "A", items: [] },
    ];
    assert.deepEqual(sortedChangelog(entries).map((e) => e.id), ["c", "d", "b", "a"]);
    const sorted = sortedChangelog();
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i - 1].date >= sorted[i].date);
    assert.equal(latestChangelogEntry()?.id, sorted[0].id);
  });

  it("has unique ids, real dates, and does not claim automated payroll, ACH, or tax filing is live", () => {
    const ids = new Set(CHANGELOG.map((e) => e.id));
    assert.equal(ids.size, CHANGELOG.length);
    for (const entry of CHANGELOG) {
      assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(entry.items.length > 0);
    }
    const text = JSON.stringify(CHANGELOG).toLowerCase();
    assert.doesNotMatch(text, /firstmonth|adminkey12/);
    assert.doesNotMatch(text, /auto(mated)? (payroll|ach|tax)/);
  });

  it("keeps /whats-new public for search engines", () => {
    assert.equal(shouldNoIndexPath("/whats-new"), false);
  });
});

describe("company custom benefits", () => {
  it("lets admins create, edit, and delete, shows employees read-only, and scopes to the company", async () => {
    const s = await setup();
    const created = await createCustom(
      jsonReq("POST", "http://127.0.0.1/api/custom-benefits", {
        name: "Dental plan",
        category: "dental",
        description: "Cleanings covered twice a year.",
        employerCost: "40",
        employeeCost: 12.5,
        eligibilityNote: "After 60 days",
        linkUrl: "https://example.com/dental",
      }, s.ownerA),
    );
    assert.equal(created.status, 201);
    const benefit = ((await created.json()) as { benefit: { id: number; employerCost: number; employeeCost: number } }).benefit;
    assert.equal(benefit.employerCost, 40);
    assert.equal(benefit.employeeCost, 12.5);

    const bad = await createCustom(jsonReq("POST", "http://127.0.0.1/api/custom-benefits", { name: "X", category: "dental", linkUrl: "javascript:alert(1)" }, s.ownerA));
    assert.equal(bad.status, 400);
    const badCat = await createCustom(jsonReq("POST", "http://127.0.0.1/api/custom-benefits", { name: "X", category: "spaceship" }, s.ownerA));
    assert.equal(badCat.status, 400);

    // Employee of company A sees it but cannot change it.
    const empList = await listCustom(jsonReq("GET", "http://127.0.0.1/api/custom-benefits", null, s.empA));
    assert.equal(empList.status, 200);
    const empBody = (await empList.json()) as { benefits: { id: number }[]; canEdit: boolean };
    assert.equal(empBody.canEdit, false);
    assert.ok(empBody.benefits.some((row) => row.id === benefit.id));
    assert.equal((await createCustom(jsonReq("POST", "http://127.0.0.1/api/custom-benefits", { name: "Nope", category: "perk" }, s.empA))).status, 403);
    assert.equal((await updateCustom(jsonReq("PATCH", "http://127.0.0.1/x", { name: "Nope", category: "perk" }, s.empA), params(benefit.id))).status, 403);
    assert.equal((await deleteCustom(jsonReq("DELETE", "http://127.0.0.1/x", null, s.empA), params(benefit.id))).status, 403);

    // Company B cannot see or change company A's benefit.
    const bList = (await (await listCustom(jsonReq("GET", "http://127.0.0.1/api/custom-benefits", null, s.ownerB))).json()) as { benefits: { id: number }[] };
    assert.equal(bList.benefits.some((row) => row.id === benefit.id), false);
    assert.equal((await updateCustom(jsonReq("PATCH", "http://127.0.0.1/x", { name: "Hijack", category: "perk" }, s.ownerB), params(benefit.id))).status, 404);
    assert.equal((await deleteCustom(jsonReq("DELETE", "http://127.0.0.1/x", null, s.ownerB), params(benefit.id))).status, 404);

    // Owner A edits and deletes.
    const edited = await updateCustom(jsonReq("PATCH", "http://127.0.0.1/x", { name: "Dental plus", category: "dental", employeeCost: "" }, s.ownerA), params(benefit.id));
    assert.equal(edited.status, 200);
    const editedBody = (await edited.json()) as { benefit: { name: string; employeeCost: number | null } };
    assert.equal(editedBody.benefit.name, "Dental plus");
    assert.equal(editedBody.benefit.employeeCost, null);
    assert.equal((await deleteCustom(jsonReq("DELETE", "http://127.0.0.1/x", null, s.ownerA), params(benefit.id))).status, 200);
    assert.equal((await deleteCustom(jsonReq("DELETE", "http://127.0.0.1/x", null, s.ownerA), params(benefit.id))).status, 404);

  });
});

describe("policy document uploads", () => {
  it("validates uploads by extension and magic bytes", () => {
    assert.equal(checkUploadedDocument(PDF, "handbook.pdf")?.mime, "application/pdf");
    assert.equal(checkUploadedDocument(PNG, "poster.PNG")?.mime, "image/png");
    assert.equal(checkUploadedDocument(DOCX, "policy.docx")?.ext, "docx");
    assert.equal(checkUploadedDocument(PDF, "handbook.png"), null);
    assert.equal(checkUploadedDocument(PDF, "handbook.exe"), null);
    assert.equal(checkUploadedDocument(Buffer.from("<html></html>"), "page.pdf"), null);
    assert.equal(checkUploadedDocument(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2]), "archive.docx"), null);
  });

  it("uploads, edits, serves, and deletes documents within the company only", async () => {
    const s = await setup();
    const up = await uploadDocument(uploadReq(s.ownerA, "handbook.pdf", PDF, { title: "Team handbook", description: "2026 edition" }));
    assert.equal(up.status, 201);
    const id = ((await up.json()) as { id: number }).id;

    const mismatch = await uploadDocument(uploadReq(s.ownerA, "fake.png", PDF));
    assert.equal(mismatch.status, 400);
    const exe = await uploadDocument(uploadReq(s.ownerA, "virus.exe", PDF));
    assert.equal(exe.status, 400);
    assert.equal((await uploadDocument(uploadReq(s.empA, "emp.pdf", PDF))).status, 403);

    const list = (await (await listDocuments(jsonReq("GET", "http://127.0.0.1/api/documents", null, s.empA))).json()) as { documents: { id: number; description: string }[] };
    assert.equal(list.documents.find((d) => d.id === id)?.description, "2026 edition");

    // Employee can download, with safe headers.
    const dl = await downloadDocument(new Request(`http://127.0.0.1/api/documents/${id}`, { headers: { cookie: s.empA } }), params(id));
    assert.equal(dl.status, 200);
    assert.equal(dl.headers.get("content-type"), "application/pdf");
    assert.match(dl.headers.get("content-disposition") ?? "", /^attachment; filename="handbook.pdf"/);
    assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
    assert.equal(Buffer.from(await dl.arrayBuffer()).subarray(0, 4).toString(), "%PDF");
    const inline = await downloadDocument(new Request(`http://127.0.0.1/api/documents/${id}?inline=1`, { headers: { cookie: s.empA } }), params(id));
    assert.match(inline.headers.get("content-disposition") ?? "", /^inline;/);

    // Employees cannot edit or delete; other companies cannot read, edit, or delete.
    assert.equal((await updateDocument(jsonReq("PATCH", "http://127.0.0.1/x", { title: "x" }, s.empA), params(id))).status, 403);
    assert.equal((await deleteDocument(jsonReq("DELETE", "http://127.0.0.1/x", null, s.empA), params(id))).status, 403);
    assert.equal((await downloadDocument(new Request("http://127.0.0.1/x", { headers: { cookie: s.ownerB } }), params(id))).status, 404);
    assert.equal((await updateDocument(jsonReq("PATCH", "http://127.0.0.1/x", { title: "Hijack" }, s.ownerB), params(id))).status, 404);
    assert.equal((await deleteDocument(jsonReq("DELETE", "http://127.0.0.1/x", null, s.ownerB), params(id))).status, 404);

    const edit = await updateDocument(jsonReq("PATCH", "http://127.0.0.1/x", { title: "Team handbook v2", description: "Updated" }, s.ownerA), params(id));
    assert.equal(edit.status, 200);
    assert.equal(((await edit.json()) as { title: string }).title, "Team handbook v2");

    assert.equal((await deleteDocument(jsonReq("DELETE", "http://127.0.0.1/x", null, s.ownerA), params(id))).status, 200);
    assert.equal((await downloadDocument(new Request("http://127.0.0.1/x", { headers: { cookie: s.ownerA } }), params(id))).status, 404);
  });
});
