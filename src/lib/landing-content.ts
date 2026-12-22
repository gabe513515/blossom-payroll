export const LANDING_FEATURES = [
  { title: "Geofenced time clock", detail: "Clock-in, clock-out, meals, and breaks with worksite location checks." },
  { title: "Scheduling", detail: "Weekly shifts, coverage, and optional shift swap and drop for the team." },
  { title: "Offer letters", detail: "Send branded offers and collect onboarding details before the first day." },
  { title: "Handbooks", detail: "Share policies and keep acknowledgments with the employee record." },
  { title: "Pay stubs and W-2s", detail: "Printable stubs, year-to-date totals, and CPA export files." },
  { title: "Same-day setup", detail: "Create the company, add staff, and run payroll without a sales call." },
] as const;

export const LANDING_FAQS = [
  {
    q: "What does Blossom calculate?",
    a: "Blossom calculates federal, state, Social Security, and Medicare withholding. The business remains responsible for filing and paying payroll taxes.",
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
    a: "Bin Charts & Food Waste Control is optional inside Blossom POS. It builds hourly prep pars from completed sales. If POS sales average 4 sandwiches at 5 AM, the 5 AM bin par is 4 instead of prepping 15 and throwing away 11. Managers can log prep and waste and review food cost variance against profit.",
  },
] as const;
