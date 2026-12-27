// Shared, plain-language legal disclosures for public pages, the footer, the payroll
// dashboard, and the welcome email. Keep wording consistent everywhere so the site never
// implies that automated direct deposit or automated tax filing is live before Check
// Embedded Payroll production is connected and a company finishes Check onboarding.

export const LIVE_TODAY_ITEMS = [
  "2026 federal income tax, Social Security, and Medicare withholding calculations, plus 50-state progressive state withholding, local tax, SUTA, SDI, and paid-leave estimates that employers and CPAs should review",
  "Printable pay stubs, payroll CSV exports, and year-to-date totals",
  "Year-end wage and tax summaries, W-2 readiness checklists, and 1099-NEC contractor summaries",
  "Form 941 and Form 940 summary worksheets for your business or CPA",
  "Employee onboarding (W-4, I-9 checklists) and employee termination with preserved records",
  "Downloadable NACHA/ACH files that you upload to your own bank",
  "Time clock, scheduling, and the optional Blossom POS add-on",
] as const;

export const CHECK_FUTURE_ITEMS = [
  "Automated ACH direct deposit to employee bank accounts",
  "Automated federal and state payroll tax filings and tax payments",
] as const;

export const CAPABILITIES_TITLE = "What Blossom Payroll does today, and what comes later";

export const CAPABILITIES_TODAY_LEAD =
  "Available today: payroll calculations, pay stubs, and reports that your business or CPA uses to pay staff and file taxes.";

export const CAPABILITIES_LATER_LEAD =
  "Not live yet: automated ACH direct deposit and automated IRS and state tax filing through our embedded payroll partner, Check. These turn on only after Check approves Blossom Payroll for production and your company finishes Check onboarding, including business (KYB), EIN, and bank verification. Until the Payroll page shows that your company is connected and approved in Check, you pay your team and file and pay payroll taxes yourself using Blossom reports and bank ACH files.";

export const NOT_ADVICE_NOTICE =
  "Blossom Payroll is software, not a CPA, law firm, or tax preparer. Its calculations, worksheets, and reminders are not legal, tax, or accounting advice. Employers remain responsible for verifying tax rates, state and local withholdings, timely tax deposits, and required filings unless and until an authorized embedded payroll partner (Check) is connected and active for their account.";

export const MONEY_NOTICE =
  "Blossom Payroll is not a bank or money transmitter and does not hold customer payroll funds. Any future automated ACH direct deposit and tax payments are processed by Check, subject to business (KYB), EIN, and bank verification and your NACHA debit authorization.";

export const EMPLOYER_DUTIES_NOTICE =
  "Employers, not Blossom Payroll, are responsible for worker classification (W-2 vs. 1099), minimum wage and overtime (FLSA), meal and rest breaks, final paycheck timing, and Form I-9 and new-hire reporting.";

export const PAYROLL_RUN_NOTICE =
  "Unless the Check panel on this page shows that your company is connected and approved in Check production, automated direct deposit and automated tax filing are not active for your company. In that case, pay your team yourself (bank ACH file, bank transfer, or check) and file and pay payroll taxes yourself or through your CPA. Blossom calculations are estimates to review, not tax or legal advice.";

export const TEXAS_FINAL_PAY_NOTICE =
  "Final paycheck timing: under the Texas Payday Law, an employee who is discharged (involuntary termination) must be paid in full within 6 calendar days of the termination date. An employee who quits or resigns is paid by the next regular payday. Other states have different deadlines, so check the rules where the employee works. The employer is responsible for meeting the deadline and for any accrued pay or PTO your policy or state law requires.";

export const WELCOME_EMAIL_NOTICE =
  "A quick note on how payroll works today: Blossom calculates 2026 federal payroll taxes, creates pay stubs, year-end summaries, 1099-NEC summaries, and Form 941/940 worksheets, and builds bank ACH files that you upload to your own bank. Automated ACH direct deposit and automated tax filing through our embedded payroll partner, Check, are not live yet. Until your Payroll page shows your company connected and approved in Check, please pay your team and file and pay payroll taxes yourself or with your CPA.";

export const FOOTER_DISCLAIMER =
  "Blossom Payroll is payroll software, not a bank, money transmitter, CPA, or law firm. Automated direct deposit and tax filing through Check are not live yet; until your account is connected and approved in Check, employers pay staff and file and pay payroll taxes themselves. Not legal, tax, or accounting advice.";
