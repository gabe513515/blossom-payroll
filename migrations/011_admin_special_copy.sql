update policies
set
  body = 'Christmas special

From December 21 through December 26, 2026, employers can get Blossom Payroll Services at 50% off.

The discount is for the payroll service: scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR.

The admin can pause the special from the promotion page.',
  updated_at = now()
where title = 'Christmas Special';
