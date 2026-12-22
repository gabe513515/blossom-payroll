#!/usr/bin/env node
/**
 * Verifies Directory add -> offer onboarding -> signed-in role access.
 * Run against a local server: BASE_URL=http://127.0.0.1:3000 node scripts/verify-directory-roles.mjs
 */

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function storeCookies(jar, response) {
  const raw = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const entry of raw) {
    const pair = entry.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
}

async function request(path, { method = "GET", body, jar, admin = false } = {}) {
  const headers = { "content-type": "application/json" };
  if (jar && jar.size > 0) headers.cookie = cookieHeader(jar);
  if (!admin && (!jar || jar.size === 0)) {
    throw new Error("Staff/manager requests need a session cookie.");
  }
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  if (jar) storeCookies(jar, response);
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { status: response.status, data, location: response.headers.get("location"), text };
}

function blockedPage(result) {
  if ([302, 303, 307, 403].includes(result.status)) return true;
  return result.status === 200 && typeof result.text === "string" && result.text.includes("NEXT_REDIRECT");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function adminRequest(path, options = {}) {
  return request(path, { ...options, admin: true });
}

async function addAndOnboard({ firstName, lastName, email, appRole, password }) {
  const listing = await adminRequest("/api/employees");
  assert(listing.status === 200, `Admin could not load employees (${listing.status}).`);
  const role = listing.data.roles[0];
  const departmentId = role.departmentId || listing.data.departments[0].id;
  const created = await adminRequest("/api/employees", {
    method: "POST",
    body: {
      firstName,
      lastName,
      roleId: role.id,
      role: role.name,
      departmentId,
      payRate: 18,
      withholdingRate: 0.18,
      payFrequency: "biweekly",
      accessLevel: appRole === "manager" ? "manager" : "staff",
      appRole,
      phone: "415-555-0100",
      email,
      hireDate: "2026-12-22",
      status: "active",
    },
  });
  assert(created.status === 201, `Could not add ${email}: ${created.status} ${created.data.error || created.data.offerError || ""}`);
  assert(created.data.offer && created.data.email, `Offer was not created for ${email}.`);
  assert(
    String(created.data.email.onboardingUrl || "").startsWith("https://blossompayroll.com/onboarding/"),
    `Onboarding URL was not canonical for ${email}.`,
  );
  const token = created.data.email.onboardingPath.split("/").pop();
  const jar = new Map();
  const offer = await request(`/api/hire-onboarding/${token}`, { jar, admin: true });
  assert(offer.status === 200, `Could not open onboarding for ${email}.`);
  const signed = await request(`/api/hire-onboarding/${token}/accept`, {
    method: "POST",
    jar,
    admin: true,
    body: { signature: `${firstName} ${lastName}` },
  });
  assert(signed.status === 200, `Could not sign offer for ${email}.`);
  const account = await request(`/api/hire-onboarding/${token}/account`, {
    method: "POST",
    jar,
    admin: true,
    body: { password },
  });
  assert(account.status === 200, `Could not create password for ${email}: ${account.data.error || account.status}`);
  assert(jar.has("blossom_session"), `No session cookie after onboarding for ${email}.`);

  const signedIn = await request("/api/auth/signin", {
    method: "POST",
    jar: new Map(),
    admin: true,
    body: { email, password },
  });
  assert(signedIn.status === 200, `Could not sign in as ${email}.`);
  const session = new Map();
  storeCookies(session, { headers: { getSetCookie: () => [] } });
  // Re-read cookies from the sign-in response by repeating with a dedicated jar.
  return { created, token, onboardingJar: jar };
}

async function signIn(email, password) {
  const jar = new Map();
  const response = await fetch(`${BASE}/api/auth/signin`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  storeCookies(jar, response);
  const data = await response.json().catch(() => ({}));
  assert(response.status === 200, `Sign-in failed for ${email}: ${data.error || response.status}`);
  assert(jar.has("blossom_session"), `Sign-in did not set a session for ${email}.`);
  return jar;
}

async function checkStaff(email, password) {
  const jar = await signIn(email, password);
  const me = await request("/api/me", { jar });
  assert(me.status === 200, "Staff /api/me failed.");
  assert(me.data.role === "employee", `Staff role was ${me.data.role}, expected employee.`);
  assert(me.data.level === "staff", `Staff level was ${me.data.level}, expected staff.`);

  const employees = await request("/api/employees", { jar });
  assert(employees.status === 200, "Staff directory API failed.");
  assert(
    (employees.data.employees || []).every((row) => row.id === me.data.employeeId),
    "Staff directory API returned other employees.",
  );

  const schedule = await request("/api/schedule", { jar });
  assert(schedule.status === 200, "Staff schedule API failed.");
  assert(
    (schedule.data.employees || []).every((row) => row.id === me.data.employeeId),
    "Staff schedule API returned other employees.",
  );

  const timesheets = await request("/api/timesheets", { jar });
  assert(timesheets.status === 200, "Staff timesheets API failed.");
  assert(
    (timesheets.data.timesheets || []).every((row) => row.employeeId === me.data.employeeId),
    "Staff timesheets API returned other employees.",
  );

  for (const path of ["/api/billing", "/api/payroll", "/api/company", "/api/invites", "/api/hiring", "/api/stats"]) {
    const result = await request(path, { jar });
    assert(result.status === 403, `${path} returned ${result.status} for staff, expected 403.`);
  }

  for (const path of ["/billing", "/payroll", "/company", "/invites", "/hiring", "/stats", "/admin"]) {
    const page = await request(path, { jar });
    assert(blockedPage(page), `${path} returned ${page.status} for staff, expected a redirect or 403.`);
  }
}

async function checkManager(email, password) {
  const jar = await signIn(email, password);
  const me = await request("/api/me", { jar });
  assert(me.status === 200, "Manager /api/me failed.");
  assert(me.data.role === "manager", `Manager role was ${me.data.role}, expected manager.`);

  const hiring = await request("/api/hiring", { jar });
  assert(hiring.status === 200, `Manager hiring API returned ${hiring.status}.`);
  const directory = await request("/api/employees", { jar });
  assert(directory.status === 200, "Manager directory API failed.");
  assert((directory.data.employees || []).length > 1, "Manager directory should see the team roster.");
  assert(
    (directory.data.employees || []).every((row) => !row.payRate),
    "Manager directory leaked pay rates.",
  );

  for (const path of ["/api/billing", "/api/payroll", "/api/company", "/api/invites", "/api/stats"]) {
    const result = await request(path, { jar });
    assert(result.status === 403, `${path} returned ${result.status} for manager, expected 403.`);
  }

  for (const path of ["/billing", "/payroll", "/company", "/invites", "/stats", "/admin"]) {
    const page = await request(path, { jar });
    assert(blockedPage(page), `${path} returned ${page.status} for manager, expected a redirect or 403.`);
  }

  const hiringPage = await request("/hiring", { jar });
  assert(hiringPage.status === 200 && !blockedPage(hiringPage), `Manager hiring page returned ${hiringPage.status}.`);
}

async function main() {
  const stamp = Date.now();
  const staffEmail = `staff.role.${stamp}@example.com`;
  const managerEmail = `manager.role.${stamp}@example.com`;
  const password = "BlossomRoleTest1";

  await addAndOnboard({
    firstName: "Riley",
    lastName: "Staff",
    email: staffEmail,
    appRole: "employee",
    password,
  });
  await checkStaff(staffEmail, password);

  await addAndOnboard({
    firstName: "Morgan",
    lastName: "Manager",
    email: managerEmail,
    appRole: "manager",
    password,
  });
  await checkManager(managerEmail, password);

  console.log("Directory role verification passed.");
  console.log(`Staff ${staffEmail} stayed employee-only.`);
  console.log(`Manager ${managerEmail} received manager access without admin APIs.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
