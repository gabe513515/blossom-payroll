import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getMyHr } from "../src/app/api/my-hr/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

async function cookieFor(email: string, name: string) {
  const { account } = await createPasswordAccount({
    name,
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: accountSub(account),
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("My HR self-service hub", () => {
  it("returns the signed-in employee's job, pay, benefits, schedule, and documents", async () => {
    const email = `hana.myhr.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 9 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Hana Kim");
    const response = await getMyHr(new Request("http://127.0.0.1/api/my-hr", { headers: { cookie } }));
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      employee: { firstName: string; lastName: string };
      pay: { employee: { payRate: number } };
      benefits: unknown[];
      policies: unknown[];
      payday: string;
      corrective: { standing: string; actions: unknown[] };
    };
    assert.equal(body.employee.firstName, "Hana");
    assert.equal(body.employee.lastName, "Kim");
    assert.equal(body.pay.employee.payRate > 0, true);
    assert.equal(Array.isArray(body.benefits), true);
    assert.equal(Array.isArray(body.policies), true);
    assert.match(body.payday, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(typeof body.corrective.standing, "string");
    assert.equal(Array.isArray(body.corrective.actions), true);
  });

  it("adds My HR to employee navigation and keeps pay masked on the hub", async () => {
    const page = await read("src/app/my-hr/page.tsx");
    const shell = await read("src/components/AppShell.tsx");
    const ring = await read("src/components/PayRingChart.tsx");
    assert.match(shell, /href: "\/my-hr"/);
    assert.match(shell, /My HR/);
    assert.match(page, /Show pay/);
    assert.match(page, /Your Team/);
    assert.match(page, /Welcome to My HR/);
    assert.match(page, /Employee Space/);
    assert.match(page, /My Pay Checks/);
    assert.match(page, /View More/);
    assert.match(page, /Current Pay Date/);
    assert.match(page, /PayRingChart/);
    assert.match(page, /Corrective actions/);
    assert.match(page, /No active corrective actions/);
    assert.match(ring, /Take-home/);
    assert.match(ring, /Taxes/);
  });
});
