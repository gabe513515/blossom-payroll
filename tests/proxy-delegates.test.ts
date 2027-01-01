import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getMaintenance } from "../src/app/api/maintenance/route";
import { GET as getProxy, POST as saveGrant } from "../src/app/api/proxy/route";
import { POST as becomeUser } from "../src/app/api/proxy/become/route";
import { PATCH as patchGrant } from "../src/app/api/proxy/grants/[id]/route";
import { GET as getMe } from "../src/app/api/me/route";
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

function cookieFrom(response: Response, fallback: string) {
  const setCookie = response.headers.get("set-cookie");
  if (!setCookie) return fallback;
  return `${fallback}; ${setCookie.split(";")[0]}`;
}

describe("proxy delegates", () => {
  it("lets only an admin grant, limits selectable targets, and honors revoke", async () => {
    const adminCookie = await cookieFor("dev@example.com", "Dev Viewer");
    const actorEmail = `hana.proxy.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 9 and company_id = 1", [actorEmail]);
    const actorCookie = await cookieFor(actorEmail, "Hana Kim");

    const denied = await saveGrant(
      new Request("http://127.0.0.1/api/proxy", {
        method: "POST",
        headers: { cookie: actorCookie, "content-type": "application/json" },
        body: JSON.stringify({ actorEmployeeId: 9, targetEmployeeId: 2, scopeNote: "Nope", active: true }),
      }),
    );
    assert.equal(denied.status, 403);

    const before = await getProxy(new Request("http://127.0.0.1/api/proxy", { headers: { cookie: actorCookie } }));
    assert.equal(before.status, 200);
    const beforeBody = (await before.json()) as { targets: Array<{ employeeId: number }> };
    assert.equal(beforeBody.targets.some((target) => target.employeeId === 2), false);

    const blocked = await becomeUser(
      new Request("http://127.0.0.1/api/proxy/become", {
        method: "POST",
        headers: { cookie: actorCookie, "content-type": "application/json" },
        body: JSON.stringify({ targetEmployeeId: 2 }),
      }),
    );
    assert.equal(blocked.status, 403);

    const created = await saveGrant(
      new Request("http://127.0.0.1/api/proxy", {
        method: "POST",
        headers: { cookie: adminCookie, "content-type": "application/json" },
        body: JSON.stringify({
          actorEmployeeId: 9,
          targetEmployeeId: 2,
          scopeNote: "Edit timesheets on their behalf.",
          active: true,
        }),
      }),
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { id: number; grants: Array<{ id: number; actorEmployeeId: number; active: boolean }> };
    const grant = createdBody.grants.find((row) => row.actorEmployeeId === 9 && row.active);
    assert.equal(Boolean(grant), true);

    const listed = await getProxy(new Request("http://127.0.0.1/api/proxy", { headers: { cookie: actorCookie } }));
    const listedBody = (await listed.json()) as { targets: Array<{ employeeId: number; name: string }> };
    assert.deepEqual(
      listedBody.targets.map((target) => target.employeeId),
      [2],
    );

    const otherTarget = await becomeUser(
      new Request("http://127.0.0.1/api/proxy/become", {
        method: "POST",
        headers: { cookie: actorCookie, "content-type": "application/json" },
        body: JSON.stringify({ targetEmployeeId: 1 }),
      }),
    );
    assert.equal(otherTarget.status, 403);

    const started = await becomeUser(
      new Request("http://127.0.0.1/api/proxy/become", {
        method: "POST",
        headers: { cookie: actorCookie, "content-type": "application/json" },
        body: JSON.stringify({ targetEmployeeId: 2 }),
      }),
    );
    assert.equal(started.status, 200);
    const proxyCookie = cookieFrom(started, actorCookie);
    const me = await getMe(new Request("http://127.0.0.1/api/me", { headers: { cookie: proxyCookie } }));
    const meBody = (await me.json()) as { role: string; proxy: { targetName: string; targetEmployeeId: number } | null };
    assert.equal(meBody.role, "manager");
    assert.equal(meBody.proxy?.targetEmployeeId, 2);
    assert.match(meBody.proxy?.targetName ?? "", /Marcus/);

    const maintenance = await getMaintenance(new Request("http://127.0.0.1/api/maintenance?start=2026-12-14&end=2026-12-27", { headers: { cookie: proxyCookie } }));
    assert.equal(maintenance.status, 200);
    const desk = (await maintenance.json()) as { totals: { shiftCount: number }; timesheets: unknown[] };
    assert.equal(desk.totals.shiftCount > 0, true);

    const revoked = await patchGrant(
      new Request(`http://127.0.0.1/api/proxy/grants/${grant!.id}`, {
        method: "PATCH",
        headers: { cookie: adminCookie, "content-type": "application/json" },
        body: JSON.stringify({ active: false }),
      }),
      { params: Promise.resolve({ id: String(grant!.id) }) },
    );
    assert.equal(revoked.status, 200);

    const after = await getProxy(new Request("http://127.0.0.1/api/proxy", { headers: { cookie: actorCookie } }));
    const afterBody = (await after.json()) as { targets: unknown[] };
    assert.equal(afterBody.targets.length, 0);

    const stale = await getMe(new Request("http://127.0.0.1/api/me", { headers: { cookie: proxyCookie } }));
    const staleBody = (await stale.json()) as { role: string; proxy: unknown };
    assert.equal(staleBody.role, "employee");
    assert.equal(staleBody.proxy, null);

    await sql("delete from proxy_grants where actor_employee_id = 9 and target_employee_id = 2");
  });

  it("adds Maintenance and Become Another User to the app shell", async () => {
    const shell = await read("src/components/AppShell.tsx");
    const proxyPage = await read("src/app/maintenance/proxy/page.tsx");
    const maintenance = await read("src/app/maintenance/page.tsx");
    assert.match(shell, /\/maintenance/);
    assert.match(shell, /Acting as/);
    assert.match(shell, /Stop proxying/);
    assert.match(proxyPage, /Become/);
    assert.match(proxyPage, /No proxy grants/);
    assert.match(maintenance, /Pay period coverage/);
    assert.match(maintenance, /Timesheet manager/);
  });
});
