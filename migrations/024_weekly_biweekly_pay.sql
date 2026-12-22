-- Employers choose weekly or biweekly payroll. Daily pay is retired.
alter table companies add column if not exists pay_schedule text not null default 'biweekly';
alter table companies drop constraint if exists companies_pay_schedule_check;
alter table companies add constraint companies_pay_schedule_check check (pay_schedule in ('weekly', 'biweekly'));

update companies
set pay_schedule = 'biweekly'
where pay_schedule is null or pay_schedule not in ('weekly', 'biweekly');

update employees
set pay_frequency = 'biweekly'
where pay_frequency is null or pay_frequency not in ('weekly', 'biweekly');

update pay_runs
set pay_frequency = 'biweekly'
where pay_frequency is null or pay_frequency not in ('weekly', 'biweekly');

update hire_offers
set pay_frequency = 'biweekly'
where pay_frequency is null or pay_frequency not in ('weekly', 'biweekly');

alter table employees drop constraint if exists employees_pay_frequency_check;
alter table employees add constraint employees_pay_frequency_check check (pay_frequency in ('weekly', 'biweekly'));

alter table pay_runs drop constraint if exists pay_runs_pay_frequency_check;
alter table pay_runs add constraint pay_runs_pay_frequency_check check (pay_frequency in ('weekly', 'biweekly'));

update policies
set summary = 'Weekly and biweekly pay, approval deadlines, overtime, and when deposits land.',
    body = 'Each company chooses weekly or biweekly payroll. Staff are paid on the company schedule.

Weekly rhythm
A weekly pay period is Monday through Sunday and closes on Sunday. Managers approve timesheets by noon on Monday. Payroll is submitted Monday afternoon. Direct deposits land on Friday.

Biweekly rhythm
A biweekly pay period is two weeks, Monday through Sunday, and closes on Sunday. Managers approve timesheets by noon on Monday. Payroll is submitted Monday afternoon. Direct deposits land on Friday.

Overtime
Hours over 40 in a single Monday-to-Sunday week are paid at 1.5 times the regular rate. Overtime is calculated by week, not by pay period. A long week cannot be averaged against a short one.

Tips
Card tips are paid with the wages for that pay period. Cash tips are declared at clock-out. Tip adjustments after payroll closes are paid on the following cycle.

Questions
If a deposit looks wrong, tell the general manager before Wednesday of payday week. Bring the timesheet dates in question.',
    updated_at = now()
where title = 'Payroll Schedule'
   or summary ilike '%daily%'
   or body ilike '%daily pay%';
