import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { buildEmployerOnboardingChecklist } from "@/lib/employer-onboarding";
import { buildLeadConfirmationEmail, deliverLeadConfirmationEmail } from "@/lib/leads";
import { canonicalEmployeePortalUrl } from "@/lib/mail";
import {
  buildFailedPaymentEmail,
  resetFailedPaymentEmailCacheForTests,
  sendFailedPaymentRecoveryEmail,
} from "@/lib/payment-recovery-mail";
import {
  buildEftpsReminderEmail,
  buildPrePaydayReminderEmail,
  computePayrollReminders,
  findUpcomingReminderCandidates,
  nextMonthlyEftpsDate,
  REMINDER_DISCLAIMER,
} from "@/lib/payroll-reminders";
import { planByTier } from "@/lib/plans";
import { isPosUpsellIndustry } from "@/lib/pos-upsell";
import { isPublicPath } from "@/lib/public-paths";
import { buildWelcomeEmail } from "@/lib/welcome-email";
import { buildTeamInviteEmail } from "@/lib/invite-mail";

const ROOT = process.cwd();
const readSrc = (rel: string) => readFile(path.join(ROOT, rel), "utf8");

describe("1. Employee Portal email links + SSR Employer/Employee switcher", () => {
  it("exports canonical Employee Portal URL", () => {
    assert.match(canonicalEmployeePortalUrl(), /\/employee$/);
  });

  it("includes Employee Portal link and no-company-setup note in team invite emails", () => {
    const empMail = buildTeamInviteEmail({ companyName: "Permian Coffee", role: "employee" });
    assert.match(empMail.text, /\/employee/);
    assert.match(empMail.text, /never need to create a company/i);
    assert.match(empMail.html, /\/employee/);

    const adminMail = buildTeamInviteEmail({ companyName: "Permian Coffee", role: "admin" });
    assert.match(adminMail.text, /\/signin/);
  });

  it("includes Employee Portal link and no-company-setup note in offer & payday emails", async () => {
    const [offersSrc, paydaySrc] = await Promise.all([
      readSrc("src/lib/offers.ts"),
      readSrc("src/lib/payday-mail.ts"),
    ]);
    assert.match(offersSrc, /canonicalEmployeePortalUrl/);
    assert.match(offersSrc, /never need to create a company/i);
    assert.match(paydaySrc, /canonicalEmployeePortalUrl/);
    assert.match(paydaySrc, /never need to create a company/i);
  });

  it("renders /signin and /signup as Server Components passing initialPortal with Employer/Employee switcher", async () => {
    const [signInPage, signUpPage, signInScreen] = await Promise.all([
      readSrc("src/app/signin/page.tsx"),
      readSrc("src/app/signup/page.tsx"),
      readSrc("src/components/SignInScreen.tsx"),
    ]);
    assert.doesNotMatch(signInPage, /"use client"/);
    assert.doesNotMatch(signUpPage, /"use client"/);
    assert.match(signInPage, /searchParams/);
    assert.match(signInPage, /initialPortal/);
    assert.match(signUpPage, /searchParams/);
    assert.match(signUpPage, /initialPortal/);
    assert.match(signInScreen, /I&apos;m an Employer/);
    assert.match(signInScreen, /I&apos;m an Employee/);
    assert.match(signInScreen, /no company setup needed/i);
  });
});

describe("2. Complete Employee Portal & Job Info / W-2 screen", () => {
  it("gives employees one-click access to Schedule, Timesheets, Pay Stubs, W-2, and Job Info without admin controls", async () => {
    const [homeDash, myPayPage, myPayApi, appShell] = await Promise.all([
      readSrc("src/components/HomeDashboard.tsx"),
      readSrc("src/app/my-pay/page.tsx"),
      readSrc("src/app/api/my-pay/route.ts"),
      readSrc("src/components/AppShell.tsx"),
    ]);
    assert.match(homeDash, /My Schedule/);
    assert.match(homeDash, /My Timesheets/);
    assert.match(homeDash, /Pay Stubs/);
    assert.ok(homeDash.includes("W-2 & Tax Docs"));
    assert.match(homeDash, /My Job Info/);

    assert.match(myPayPage, /id="job-info"/);
    assert.match(myPayPage, /id="paystubs"/);
    assert.match(myPayPage, /id="w2"/);
    assert.ok(myPayPage.includes("Employer / Company"));
    assert.ok(myPayPage.includes("Hire / Start Date"));
    assert.ok(myPayPage.includes("Direct Deposit / Payout"));
    assert.match(myPayPage, /Official filed/);

    assert.match(myPayApi, /federal_withholding/);
    assert.match(myPayApi, /social_security/);
    assert.match(myPayApi, /medicare/);
    assert.match(myPayApi, /ptoRequests/);

    assert.match(appShell, /Pay & W-2/);
    assert.match(appShell, /My Schedule/);
  });
});

describe("3. Employer Dashboard Onboarding Checklist", () => {
  it("tracks all 5 setup steps accurately and marks allComplete only when all 5 are done", () => {
    const empty = buildEmployerOnboardingChecklist({
      employeeCount: 0,
      hasPaySchedule: false,
      hasBankAch: false,
      payRunCount: 0,
      hasPayoutExport: false,
    });
    assert.equal(empty.total, 5);
    assert.equal(empty.completed, 0);
    assert.equal(empty.allComplete, false);

    const partial = buildEmployerOnboardingChecklist({
      employeeCount: 3,
      hasPaySchedule: true,
      hasBankAch: false,
      payRunCount: 0,
      hasPayoutExport: false,
    });
    assert.equal(partial.completed, 2);
    assert.equal(partial.allComplete, false);

    const done = buildEmployerOnboardingChecklist({
      employeeCount: 3,
      hasPaySchedule: true,
      hasBankAch: true,
      payRunCount: 1,
      hasPayoutExport: true,
    });
    assert.equal(done.completed, 5);
    assert.equal(done.allComplete, true);
  });

  it("exposes checklist and reminders only to admin role on dashboard", async () => {
    const [dashLib, dashUi] = await Promise.all([
      readSrc("src/lib/dashboard.ts"),
      readSrc("src/components/HomeDashboard.tsx"),
    ]);
    assert.match(dashLib, /const isOwnerAdmin = viewer.role === "admin"/);
    assert.ok(dashUi.includes('access.role === "admin" ? <EmployerOnboardingChecklist'));
    assert.ok(dashUi.includes('access.role === "admin" ? <PayrollReminderBanner'));
  });
});

describe("4. Walkthrough follow-up & Failed-payment recovery emails", () => {
  it("builds a personal walkthrough confirmation email without promo codes", async () => {
    const lead = {
      name: "Jordan Lee",
      email: "jordan@example.com",
      businessName: "West Texas Grill",
      teamSize: "12",
      contactPreference: "432-555-0199",
      note: "Want to see payroll and POS",
      sourcePage: "https://blossompayroll.com/",
    };
    const mail = buildLeadConfirmationEmail(lead);
    assert.match(mail.subject, /West Texas Grill/);
    assert.match(mail.text, /432-994-5563/);
    assert.doesNotMatch(mail.text, /FIRSTMONTH/i);
    assert.doesNotMatch(mail.html, /FIRSTMONTH/i);

    const sent = await deliverLeadConfirmationEmail(lead, async () => ({
      status: "sent",
      provider: "resend",
      detail: "ok",
    }));
    assert.equal(sent.sent, true);

    const failed = await deliverLeadConfirmationEmail(lead, async () => {
      throw new Error("network down");
    });
    assert.equal(failed.sent, false);
  });

  it("builds and sends idempotent failed-payment recovery emails with billing link", async () => {
    resetFailedPaymentEmailCacheForTests();
    const email = buildFailedPaymentEmail({ companyName: "Basin Coffee", amountDueCents: 4900 });
    assert.match(email.subject, /Basin Coffee/);
    assert.ok(email.text.includes("$49.00"));
    assert.ok(email.text.includes("/billing"));
    assert.match(email.text, /432-994-5563/);
    assert.doesNotMatch(email.text, /FIRSTMONTH/i);

    let sendCalls = 0;
    const fakeSend = async () => {
      sendCalls += 1;
      return { status: "sent" as const, provider: "resend" as const, detail: "ok" };
    };
    const first = await sendFailedPaymentRecoveryEmail(
      { invoiceId: "in_test_123", to: "owner@example.com", companyName: "Basin Coffee", amountDueCents: 4900 },
      { send: fakeSend },
    );
    assert.equal(first.sent, true);
    assert.equal(sendCalls, 1);

    const second = await sendFailedPaymentRecoveryEmail(
      { invoiceId: "in_test_123", to: "owner@example.com", companyName: "Basin Coffee", amountDueCents: 4900 },
      { send: fakeSend },
    );
    assert.equal(second.sent, false);
    assert.equal(second.skippedReason, "already_sent");
    assert.equal(sendCalls, 1);

    const webhookSrc = await readSrc("src/app/api/billing/webhook/route.ts");
    assert.match(webhookSrc, /invoice.payment_failed/);
    assert.match(webhookSrc, /sendFailedPaymentRecoveryEmail/);
  });
});

describe("5. Annual billing promotion & industry-targeted POS upsell", () => {
  it("highlights annual billing savings in welcome email for monthly subscribers", () => {
    const starter = planByTier("starter")!;
    const monthly = buildWelcomeEmail({ companyName: "Mesa Bakery", plan: starter, interval: "month", includesPos: false });
    assert.ok(monthly.text.includes("Starter $490/yr"));
    assert.ok(monthly.text.includes("Growth $990/yr"));
    assert.ok(monthly.text.includes("Scale $1,990/yr"));
    assert.match(monthly.text, /save 2 months/i);
    assert.match(monthly.text, /upgrade your plan at absolutely any time/i);
    assert.doesNotMatch(monthly.text, /FIRSTMONTH/i);
  });

  it("matches POS upsell industries accurately", () => {
    assert.equal(isPosUpsellIndustry("restaurant"), true);
    assert.equal(isPosUpsellIndustry("Cafe & Bakery"), true);
    assert.equal(isPosUpsellIndustry("food and beverage"), true);
    assert.equal(isPosUpsellIndustry("hospitality"), true);
    assert.equal(isPosUpsellIndustry("retail"), true);
    assert.equal(isPosUpsellIndustry("salon"), true);
    assert.equal(isPosUpsellIndustry("storefront"), true);

    assert.equal(isPosUpsellIndustry("construction"), false);
    assert.equal(isPosUpsellIndustry("office"), false);
    assert.equal(isPosUpsellIndustry("healthcare"), false);
    assert.equal(isPosUpsellIndustry(""), false);
  });
});

describe("6. Pre-payday & EFTPS tax deposit reminders", () => {
  it("rolls weekend EFTPS 15th dates forward to Monday and computes upcoming reminders", () => {
    // Aug 15, 2026 is a Saturday -> rolls forward to Monday Aug 17, 2026
    assert.equal(nextMonthlyEftpsDate("2026-08-01"), "2026-08-17");
    // Nov 15, 2026 is a Sunday -> rolls forward to Monday Nov 16, 2026
    assert.equal(nextMonthlyEftpsDate("2026-11-01"), "2026-11-16");
    // Past the 15th rolls to next month
    assert.equal(nextMonthlyEftpsDate("2026-09-16"), "2026-10-15");

    const banner = computePayrollReminders({
      today: "2026-10-13",
      payday: "2026-10-15",
      paySchedule: "biweekly",
    });
    assert.equal(banner.daysUntilPayday, 2);
    assert.equal(banner.paydayUrgent, true);
    assert.equal(banner.eftpsDueDate, "2026-10-15");
    assert.equal(banner.daysUntilEftps, 2);
    assert.equal(banner.eftpsUrgent, true);
    assert.equal(banner.disclaimer, REMINDER_DISCLAIMER);
  });

  it("identifies companies with payday in 2 days or EFTPS window and formats reminder emails", () => {
    const candidates = findUpcomingReminderCandidates(
      [
        { companyId: 1, companyName: "Acme Shop", ownerEmail: "owner@acme.com", paySchedule: "biweekly", payday: "2026-10-15" },
        { companyId: 2, companyName: "Far Shop", ownerEmail: "owner@far.com", paySchedule: "biweekly", payday: "2026-10-25" },
      ],
      "2026-10-13",
    );
    assert.equal(candidates.filter((c) => c.kind === "pre_payday").length, 1);
    assert.equal(candidates.filter((c) => c.kind === "eftps_deposit").length, 2);

    const paydayMail = buildPrePaydayReminderEmail({ companyName: "Acme Shop", payday: "2026-10-15" });
    assert.match(paydayMail.text, /2026-10-15/);
    assert.match(paydayMail.text, /not tax or legal advice/i);

    const eftpsMail = buildEftpsReminderEmail({ companyName: "Acme Shop", dueDate: "2026-10-15" });
    assert.match(eftpsMail.text, /EFTPS/i);
    assert.match(eftpsMail.text, /not tax or legal advice/i);
  });
});

describe("7. Local & Industry SEO landing pages", () => {
  it("registers both SEO pages in public-paths, sitemap, and PublicFooter without promo codes", async () => {
    assert.equal(isPublicPath("/midland-odessa-payroll"), true);
    assert.equal(isPublicPath("/restaurant-retail-payroll-pos"), true);

    const [midland, restaurant, sitemap, footer] = await Promise.all([
      readSrc("src/app/midland-odessa-payroll/page.tsx"),
      readSrc("src/app/restaurant-retail-payroll-pos/page.tsx"),
      readSrc("src/app/sitemap.ts"),
      readSrc("src/components/PublicFooter.tsx"),
    ]);

    for (const page of [midland, restaurant]) {
      assert.match(page, /PublicFooter/);
      assert.match(page, /432-994-5563/);
      assert.match(page, /overflow-x-clip/);
      assert.doesNotMatch(page, /FIRSTMONTH/i);
    }
    assert.ok(sitemap.includes("/midland-odessa-payroll"));
    assert.ok(sitemap.includes("/restaurant-retail-payroll-pos"));
    assert.ok(footer.includes("/midland-odessa-payroll"));
    assert.ok(footer.includes("/restaurant-retail-payroll-pos"));
  });
});
