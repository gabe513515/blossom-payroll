import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getMaintenance } from "../src/app/api/maintenance/route";
import { POST as authorize } from "../src/app/api/maintenance/authorize/route";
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

describe("timesheet manager authorization", () => {
  it("returns team summary rows and persists authorization", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const response = await getMaintenance(new Request("http://127.0.0.1/api/maintenance?start=2026-12-14&end=2026-12-27", { headers: { cookie } }));
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      team: Array<{ id: number; timesheetIds: number[]; codes: { reg: number }; authorization: string }>;
    };
    assert.equal(body.team.length > 0, true);
    const row = body.team.find((item) => item.timesheetIds.length > 0);
    assert.equal(Boolean(row), true);
    const targetId = row!.timesheetIds[0];
    const authorized = await authorize(
      new Request("http://127.0.0.1/api/maintenance/authorize", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ timesheetIds: [targetId], action: "authorize" }),
      }),
    );
    assert.equal(authorized.status, 200);
    const status = await sql<{ authorization_status: string; status: string }>(
      "select authorization_status, status from timesheets where id = $1",
      [targetId],
    );
    assert.equal(status[0]?.authorization_status, "authorized");
    assert.equal(status[0]?.status, "approved");
    await authorize(
      new Request("http://127.0.0.1/api/maintenance/authorize", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ timesheetIds: [targetId], action: "unauthorize" }),
      }),
    );
  });

  it("renders the team summary, coverage tab, and show edits controls", async () => {
    const page = await read("src/app/maintenance/page.tsx");
    assert.match(page, /My Team Summary/);
    assert.match(page, /Mass authorize/);
    assert.match(page, /Show edits/);
    assert.match(page, /Pay-period coverage/);
    assert.match(page, /Work details/);
  });
});
