-- Daily pay sits beside the biweekly cycle. A day already covered by a pay stub is not paid again.
alter table employees add column if not exists pay_frequency text not null default 'biweekly';
alter table employees drop constraint if exists employees_pay_frequency_check;
alter table employees add constraint employees_pay_frequency_check check (pay_frequency in ('biweekly', 'daily'));

alter table pay_runs add column if not exists pay_frequency text not null default 'biweekly';
alter table pay_runs drop constraint if exists pay_runs_pay_frequency_check;
alter table pay_runs add constraint pay_runs_pay_frequency_check check (pay_frequency in ('biweekly', 'daily'));

update employees
set pay_frequency = 'daily'
where id in (4, 6, 10, 12);

update policies
set summary = 'Daily and biweekly pay, approval deadlines, overtime, and when deposits land.',
    body = 'Blossom Payroll Services pays on two schedules. Most staff are paid every other Friday. Staff set to daily pay are paid the day after a closed work day.

Biweekly rhythm
A biweekly pay period is two weeks, Monday through Sunday, and closes on Sunday. Managers approve timesheets by noon on Monday. Payroll is submitted Monday afternoon. Direct deposits land on Friday.

Daily pay
Daily pay covers one work day. The day has to be closed, and that person''s timesheets from Monday through that day have to be approved, because overtime is still counted by the week. Approved daily pay is deposited the next day. Hours already paid on a daily run are left off the biweekly register.

Overtime
Hours over 40 in a single Monday-to-Sunday week are paid at 1.5 times the regular rate. Overtime is calculated by week, not by pay period or by day. A long week cannot be averaged against a short one.

Tips
Card tips are paid with the wages for that day or that biweekly period. Cash tips are declared at clock-out. Tip adjustments after payroll closes are paid on the following cycle.

Questions
If a deposit looks wrong, tell the general manager the same day for daily pay, or before Wednesday of payday week for biweekly pay. Bring the timesheet dates in question.',
    updated_at = now()
where id = 6;

-- One paid daily run so daily stubs and the W-2 include a same-week daily payment.
-- 2026-12-16: Jordan Hale 6.50h, Diego Alvarez 7.50h, Theo Brennan 5.93h. All regular; the week is under 40.
insert into pay_runs (id, period_start, period_end, status, gross_total, net_total, processed_at, paid_at, pay_frequency)
values (2, '2026-12-16', '2026-12-16', 'paid', 442.08, 365.86, '2026-12-17 09:00:00+00', '2026-12-17 15:00:00+00', 'daily');
select setval('pay_runs_id_seq', 2);

insert into pay_stubs (
  pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips,
  gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer
) values
  (2, 4, 6.50, 0, 15.00, 97.50, 0, 46.00, 143.50, 22.96, 120.54, 97.50, 0, 0, 0),
  (2, 10, 7.50, 0, 17.50, 131.25, 0, 0, 131.25, 22.31, 108.94, 131.25, 0, 0, 0),
  (2, 12, 5.93, 0, 16.75, 99.33, 0, 68.00, 167.33, 25.98, 136.38, 99.33, 0.05, 4.97, 2.98);
