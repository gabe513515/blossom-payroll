create table promotions (
  id serial primary key,
  title text not null,
  summary text not null,
  details text not null,
  discount_percent integer not null check (discount_percent between 1 and 100),
  starts_on date not null,
  ends_on date not null,
  active boolean not null default true
);

insert into promotions (id, title, summary, details, discount_percent, starts_on, ends_on, active)
values (
  1,
  'Christmas special',
  'Get Blossom Payroll Services at 50% off from December 21 through December 26.',
  'The Christmas special is 50% off Blossom Payroll Services. New employers who get the payroll service from December 21 through December 26, 2026 pay half the service price. The discount covers scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR. It is an offer to get the payroll service.',
  50,
  '2026-12-21',
  '2026-12-26',
  true
);
select setval('promotions_id_seq', 1);

insert into policies (title, category, summary, body)
values (
  'Christmas Special',
  'Promotions',
  'The Christmas special is 50% off Blossom Payroll Services from December 21 through December 26.',
  'Christmas special

From December 21 through December 26, 2026, employers can get Blossom Payroll Services at 50% off.

The discount is for the payroll service: scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR.

A manager can pause the special from the promotion page.'
);
