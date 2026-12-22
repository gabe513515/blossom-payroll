export const SITE_URL = (
  process.env.RENDER_EXTERNAL_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://blossom-payroll.onrender.com"
).replace(/\/+$/, "");

export const SITE_TITLE = "Blossom Payroll | Scheduling, timesheets, and payroll for employers";

export const SITE_DESCRIPTION =
  "Blossom Payroll helps employers run scheduling, timesheets, payroll, pay stubs, benefits, hiring, and HR. Create an account or sign in with email and password, or with Google.";
