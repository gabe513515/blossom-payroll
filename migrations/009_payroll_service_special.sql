update promotions
set
  summary = 'Get Blossom Payroll Services at 50% off from December 21 through December 26.',
  details = 'The Christmas special is 50% off Blossom Payroll Services. New employers who get the payroll service from December 21 through December 26, 2026 pay half the service price. The discount covers scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR. It is an offer to get the payroll service.'
where id = 1;

update policies
set
  summary = 'The Christmas special is 50% off Blossom Payroll Services from December 21 through December 26.',
  body = 'Christmas special

From December 21 through December 26, 2026, employers can get Blossom Payroll Services at 50% off.

The discount is for the payroll service: scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR.

A manager can pause the special from the promotion page.',
  updated_at = now()
where title = 'Christmas Special';
