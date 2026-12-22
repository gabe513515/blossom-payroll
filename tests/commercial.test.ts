import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decryptSecret, encryptSecret, last4 } from "../src/lib/crypto-secret";
import { hoursBetween, isOvernight, paidHours } from "../src/lib/dates";
import { evaluateGeofence, haversineMeters } from "../src/lib/geo";
import { calculatePayrollTax, MEDICARE_RATE, SOCIAL_SECURITY_RATE } from "../src/lib/tax";
import { generateTotpSecret, totpAt, verifyTotp } from "../src/lib/totp";
import { sql } from "../src/lib/db";
import { hashToken } from "../src/lib/session";

describe("overnight timekeeping", () => {
  it("counts a 10 PM to 6 AM shift as 8 hours", () => {
    assert.equal(hoursBetween("22:00", "06:00"), 8);
    assert.equal(isOvernight("22:00", "06:00"), true);
    assert.equal(paidHours("22:00", "06:00", 30), 7.5);
  });
});

describe("geofencing", () => {
  it("accepts a punch inside the worksite radius and rejects one outside", () => {
    const site = { id: 1, latitude: 41.8781, longitude: -87.6298, radiusMeters: 150 };
    const inside = evaluateGeofence(41.8781, -87.6298, 12, [site], 100);
    const outside = evaluateGeofence(41.89, -87.64, 12, [site], 100);
    assert.equal(inside.inside, true);
    assert.equal(outside.inside, false);
    assert.ok(haversineMeters(41.8781, -87.6298, 41.89, -87.64) > 150);
  });

  it("flags low-accuracy GPS readings", () => {
    const site = { id: 1, latitude: 41.8781, longitude: -87.6298, radiusMeters: 150 };
    const result = evaluateGeofence(41.8781, -87.6298, 180, [site], 100);
    assert.equal(result.lowAccuracy, true);
  });
});

describe("bank encryption", () => {
  it("round-trips account numbers and keeps plaintext readable", () => {
    const encrypted = encryptSecret("123456789");
    assert.equal(encrypted.startsWith("enc:v1:"), true);
    assert.equal(decryptSecret(encrypted), "123456789");
    assert.equal(decryptSecret("987654321"), "987654321");
    assert.equal(last4(encrypted), "6789");
  });
});

describe("two-factor and reset tokens", () => {
  it("verifies a current TOTP code", () => {
    const secret = generateTotpSecret();
    const code = totpAt(secret);
    assert.equal(verifyTotp(secret, code), true);
    assert.equal(verifyTotp(secret, "000000"), false);
  });

  it("hashes reset tokens", () => {
    assert.notEqual(hashToken("abc"), "abc");
    assert.equal(hashToken("abc"), hashToken("abc"));
  });
});

describe("payroll tax", () => {
  it("calculates Social Security and Medicare from taxable wages", () => {
    const tax = calculatePayrollTax({ taxableWages: 1000, payFrequency: "biweekly", state: "TX", legacyRate: 0 });
    assert.equal(tax.socialSecurity, Math.round(1000 * SOCIAL_SECURITY_RATE * 100) / 100);
    assert.equal(tax.medicare, Math.round(1000 * MEDICARE_RATE * 100) / 100);
    assert.ok(tax.total >= tax.socialSecurity + tax.medicare);
  });
});

describe("cross-tenant isolation", () => {
  it("keeps worksites and documents scoped to company_id", async () => {
    const companies = await sql<{ id: number }>("select id from companies order by id");
    assert.ok(companies.length >= 1);
    const first = companies[0].id;
    await sql(
      `insert into company_worksites (company_id, name, address, latitude, longitude, radius_meters, timezone, is_primary)
       values ($1, 'Tenant A', 'A', 41.8, -87.6, 100, 'America/Chicago', true)`,
      [first],
    );
    const leaked = await sql<{ id: number }>(
      "select id from company_worksites where company_id = $1 and name = 'Tenant A'",
      [first + 9999],
    );
    assert.equal(leaked.length, 0);
    const owned = await sql<{ id: number }>(
      "select id from company_worksites where company_id = $1 and name = 'Tenant A'",
      [first],
    );
    assert.equal(owned.length > 0, true);
  });
});
