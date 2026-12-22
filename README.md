# Blossom Payroll

Blossom Payroll covers scheduling, timesheets, weekly and biweekly payroll, pay stubs and year-end totals, the 401(k) with a 3% employer contribution, benefits, hiring and onboarding, the staff directory, HR policies, and labor statistics. Employers choose weekly or biweekly payroll during company setup and can change it later on the Company page.

Each client company has its own records. A company such as Popeyes sees only its own employees, payroll, and tax data. Another company is separate.

People sign in with email and password. A new email can create an account and set up a company. During setup the company chooses its industry and whether payroll runs weekly or biweekly, and Blossom seeds starter departments and job roles for that industry. Company admins can add, rename, and assign their own roles from the Company page. An email that is already on a company invite, staff record, or firm record stays closed until the company confirms the password account. Passwords are stored as scrypt hashes, and the session stays in an HTTP-only cookie.

- Company admin: owns the company, runs payroll, edits bank accounts, and views tax filings.
- Manager: approves timesheets and PTO. Managers cannot see pay rates or bank details.
- Employee: sees their own pay stubs and year-end totals, and can update their own direct deposit.
- Payroll specialist: the Blossom firm stays linked to the client company and can run payroll. The client keeps ownership.

When a company admin adds someone in Directory, the App access choice (Staff / Employee, Manager, or Company Admin) is stored with that person. After they open the onboarding link and create a password, they sign in with that same access. Staff see only their own schedule, hours, PTO, and pay. Managers see team operations without Billing, Company settings, Invites, Payroll, or Labor. Company admins keep their own workspace and never receive Super Admin.

The firm can add a client and record an invite for the company owner. Access opens when that person signs in with the invited email and the account is confirmed.

Company admins and managers can send a new-hire offer letter from Hiring, Directory, or Invites. Adding an employee in Directory with an email address sends that offer letter and onboarding email by default, unless the sender unchecks the option. The email includes an onboarding link at `https://blossompayroll.com/onboarding/<token>`. If Resend (`RESEND_API_KEY`) or SMTP (`SMTP_HOST`) is configured, Blossom sends the email. If no email provider is configured, the offer is still created and the sender can copy the onboarding link. The new hire reviews the offer, e-signs it, creates a password, submits onboarding details, and completes Form I-9 Section 1. The company then verifies onboarding and Form I-9 Section 2. Full Social Security numbers are not stored.

The same web app installs on Android and on iPhone or iPad. Android can install it from the browser prompt. On iPhone or iPad, use Share, then Add to Home Screen.

Super Admins sign in at `/signin` with a verified Super Admin email and land on `/admin`. That dashboard is locked to `gabeespinoza66@gmail.com` and `timothygalloway2006@gmail.com` by default. Additional Super Admin emails can be added with `SUPER_ADMIN_EMAIL` or the comma-separated `SUPER_ADMIN_EMAILS` env var. The dashboard shows company signups, subscriptions, billing, custom monthly prices, and company details. Super Admin can also remove a company from the service. Other signed-in users cannot open `/admin` or `/api/admin`.

Clear flat plan prices are Starter $49/month, Growth $99/month, and Scale $199/month on the landing page, Billing, and checkout. A promo code can be entered on Billing when an employer has one. Default prices stay at the standard monthly amounts. What you see is what you pay. No hidden fees.

Company owners can open Billing to choose Starter (up to 15 employees, $49/month), Growth (up to 50 employees, $99/month), or Scale (unlimited employees, $199/month). Checkout and the billing portal run on Stripe. Card numbers are not collected in this app. Live checkout starts after `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are added in App Secrets. Until then, the Billing page still shows the plans and a setup note.

Employers can share a public careers page at `/careers/<company-slug>` so applicants can apply without signing in. Payroll can run weekly or biweekly, either by clicking to run or with Automatic Payroll after a period closes and timesheet, W-4, and I-9 checks are clear.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Local data is stored in `.pglite/` and is seeded on first start. The local viewer is simulated.

## Data

The app uses Postgres when `DATABASE_URL` is set. Without it, local development uses an in-memory SQLite fallback. Production refuses to start without `DATABASE_URL`. Schema and sample data live in `migrations/`.

## Environment variables

- `DATABASE_URL` — Postgres connection string. Required in production.
- `SESSION_SECRET` — session signing secret. Required in production.
- `BANK_ENCRYPTION_KEY` — AES-256-GCM key for employee bank numbers. Required in production.
- `STRIPE_SECRET_KEY` — required to create Checkout sessions and charge cards. New companies stay locked until payment succeeds.
- `STRIPE_WEBHOOK_SECRET` — verifies Stripe webhook events that keep subscription status current.
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` or `STRIPE_PUBLISHABLE_KEY` — enables embedded Stripe Checkout so the owner can enter card details in the billing flow.
- Optional Stripe Price IDs are not required; Checkout uses the plan monthly amount or a Super Admin custom price.
- `APP_BASE_URL` — public origin used for email logo and links. Defaults to `https://blossompayroll.com`.
- `RESEND_API_KEY` or `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` — email for verification, password reset, 2FA codes, and offer letters. If email cannot be sent in production, the app returns a friendly error and never sends reset links or codes back to the browser. Unit tests can still read preview fallbacks. Every HTML email includes the Blossom Payroll logo.
- Optional S3/R2: `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, `S3_ENDPOINT`. Without these, uploaded documents are stored in Postgres.

Health checks can use `/api/health`. Privacy and terms are at `/privacy` and `/terms`. Capacitor packaging notes are in `docs/MOBILE_STORES.md`.

Sample data covers one sample restaurant employer, staff across Management, Front of House, Kitchen, and Bar, several weeks of shifts, timesheets with pending approvals and an overtime alert, a closed pay period ready for payroll, one paid payroll run, benefits, open roles, and HR documents. New companies choose a different industry and do not receive those restaurant roles unless they pick Restaurant & Hospitality.
