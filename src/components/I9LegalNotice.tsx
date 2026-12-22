export function I9LegalNotice() {
  return (
    <div className="grid gap-2 rounded-2xl border border-copper/40 bg-[#fff6ea] p-4 text-sm leading-6 text-ink">
      <p className="font-medium text-pine-deep">Official USCIS Form I-9 is still required</p>
      <p>
        Blossom Payroll&apos;s digital I-9 workflow is an onboarding record and checklist. It does not replace the official
        federal USCIS Form I-9. Download the official fillable form at{" "}
        <a href="https://www.uscis.gov/i-9" className="text-pine underline" target="_blank" rel="noreferrer">
          https://www.uscis.gov/i-9
        </a>
        .
      </p>
      <p>
        Employees may choose which acceptable List A or List B + C documents to present from the USCIS Lists of Acceptable
        Documents. Employers may not specify which documents an employee must provide.
      </p>
      <p>
        Section 1 is due no later than the first day of employment. Section 2 is due within 3 business days of the start
        date. Retain the official Form I-9 for 3 years after the hire date or 1 year after termination, whichever is later.
      </p>
    </div>
  );
}
