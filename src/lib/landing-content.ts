export const LANDING_FEATURES = [
  { title: "Geofenced time clock", detail: "Clock-in, clock-out, meals, and breaks. Worksite location checks turn on once you add your worksite location." },
  { title: "Scheduling", detail: "Weekly shifts, coverage, and optional shift swap and drop for the team." },
  { title: "Offer letters", detail: "Send polished offer letters with your company name and collect onboarding details before the first day." },
  { title: "Handbooks", detail: "Share policies and keep acknowledgments with the employee record." },
  { title: "Pay stubs and year-end totals", detail: "Printable stubs, year-to-date totals, and a year-end wage and tax summary your CPA can use for W-2s." },
  { title: "Same-day setup", detail: "Create the company, add staff, and run payroll without a sales call." },
] as const;

export const LANDING_FAQS = [
  {
    q: "What does Blossom calculate?",
    a: "Blossom estimates federal, state, Social Security, and Medicare withholding from each employee's W-4 and tax state. State amounts use a flat estimate per state, so employers and CPAs should review them. Automated direct deposit and automated tax filing through our embedded payroll partner, Check, are not live yet. Until your Payroll page shows your company connected and approved in Check, your business or your CPA pays your team and files and pays payroll taxes.",
  },
  {
    q: "Are there setup fees or a long-term contract?",
    a: "No. Plans can be billed monthly or annually, with no setup fee and no long-term contract. Annual billing is 10 times the monthly price and saves 2 months.",
  },
  {
    q: "Can employees clock in from a phone?",
    a: "Yes. The same web app works in the browser and can be installed on Android, iPhone, or iPad.",
  },
  {
    q: "Is there a point of sale add-on?",
    a: "Yes. Blossom POS is a $100/month or $1,000/year add-on for companies on a Blossom Payroll plan. Cash sales can be recorded in the register. Card payments require Stripe setup for that merchant. Food shops can optionally turn on Bin Charts & Food Waste Control.",
  },
  {
    q: "Is the Operations Templates Library included?",
    a: "Yes. Every Blossom Payroll plan includes the Operations Templates Library at no extra cost: hourly bin charts, preventive maintenance charts, opening and closing checklists, temperature logs, waste sheets, and inventory reorder sheets. Managers can print the sheets or download CSV files.",
  },
  {
    q: "How do Bin Charts help restaurants cut food waste?",
    a: "Bin Charts & Food Waste Control is optional inside Blossom POS. It builds hourly prep pars from completed sales. Managers can log prep and waste and review food cost, including logged waste, against profit.",
  },
] as const;

export const CALCULATOR_FAQS = [
  {
    q: "How does the calculator pick a plan?",
    a: "It picks the smallest Blossom Payroll plan that fits your team. Starter covers up to 15 employees at $49 a month or $490 a year, Growth covers up to 50 employees at $99 a month or $990 a year, and Scale has no staff cap at $199 a month or $1,990 a year.",
  },
  {
    q: "Is the comparison a quote from another payroll company?",
    a: "No. The comparison uses example numbers for a base fee plus a fee for each person, and you can change both to match a quote you actually received. Your real bill may be different.",
  },
  {
    q: "Does annual billing cost less?",
    a: "Yes. Annual billing is 10 times the monthly price, so you pay for 10 months and get 12.",
  },
  {
    q: "Can I add Blossom POS in the calculator?",
    a: "Yes. Turn on the Blossom POS add-on to include $100 a month or $1,000 a year on top of the payroll plan.",
  },
  {
    q: "Can someone walk me through switching?",
    a: "Yes. Call 432-994-5563 directly and get your first month free, or send the walkthrough form on this page and Gabriel or Timothy will get back to you.",
  },
] as const;
