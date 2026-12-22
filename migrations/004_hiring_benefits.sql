alter table employees add column if not exists retirement_rate numeric(5, 4) not null default 0;
alter table pay_stubs add column if not exists eligible_wages numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists retirement_rate numeric(5, 4) not null default 0;
alter table pay_stubs add column if not exists retirement_employee numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists retirement_employer numeric(10, 2) not null default 0;

create table benefits (
  id serial primary key,
  name text not null,
  category text not null,
  summary text not null,
  details text not null,
  employer_paid text not null
);

create table employee_benefits (
  employee_id integer not null references employees(id),
  benefit_id integer not null references benefits(id),
  status text not null check (status in ('enrolled', 'eligible', 'waived')),
  primary key (employee_id, benefit_id)
);

create table job_openings (
  id serial primary key,
  title text not null,
  department_id integer not null references departments(id),
  pay_min numeric(8, 2) not null,
  pay_max numeric(8, 2) not null,
  status text not null check (status in ('open', 'closed')),
  summary text not null
);

create table candidates (
  id serial primary key,
  opening_id integer not null references job_openings(id),
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,
  stage text not null check (stage in ('applied', 'interview', 'offer', 'hired', 'declined')),
  notes text not null default '',
  employee_id integer references employees(id),
  created_at timestamptz not null default now()
);

create table onboarding_tasks (
  id serial primary key,
  employee_id integer not null references employees(id),
  title text not null,
  detail text not null,
  done boolean not null default false,
  sort_order integer not null
);

insert into benefits (id, name, category, summary, details, employer_paid) values
  (1, 'Medical', 'Health', 'Blossom pays the employee premium for the cafe medical plan.', 'Coverage starts on the first of the month after 60 days. Employee-only medical is paid by Blossom. Dependent coverage can be added at the employee rate posted in the office.', 'Employee premium paid by Blossom'),
  (2, 'Dental and vision', 'Health', 'Preventive dental and an annual vision exam.', 'Cleanings twice a year and one vision exam. Frames are covered up to the plan allowance.', '100% of the employee premium'),
  (3, 'Paid time off', 'Time off', 'PTO accrues after 90 days and can be used for vacation or sick time.', 'Full-time staff accrue up to 80 hours a year. Requests go through the schedule at least 14 days ahead, except sick call-outs.', 'Paid at the regular rate'),
  (4, 'Shift meal', 'Workplace', 'One meal on every shift of six hours or more.', 'The meal is taken on the unpaid break or after clock-out, from the posted staff menu.', 'One staff meal per qualifying shift'),
  (5, '401(k)', 'Retirement', 'Contribute any amount and Blossom adds 3% of eligible wages.', 'Eligible wages are regular pay plus overtime. Tips are not included. If the employee contribution is 0%, the Blossom contribution is also 0%. If the employee contributes, Blossom adds 3%, even when the employee contribution is below 3%. Employee contributions are pre-tax and come out of net pay.', 'Additional 3% when the employee contributes'),
  (6, 'Paid sick time', 'Time off', 'Sick time is paid from the PTO balance when one is available.', 'Call out under the attendance policy. A doctor note is required after three consecutive missed shifts.', 'Paid from accrued PTO');
select setval('benefits_id_seq', 6);

update employees set retirement_rate = case id
  when 1 then 0.06
  when 2 then 0.04
  when 3 then 0.05
  when 4 then 0
  when 5 then 0.03
  when 6 then 0
  when 7 then 0
  when 8 then 0.08
  when 9 then 0.04
  when 10 then 0
  when 11 then 0.02
  when 12 then 0.05
  else 0
end;

insert into employees (id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, phone, email, hire_date, status)
values (13, 'Casey', 'Nguyen', 'Prep Cook', 3, 16.50, 0.15, 0, '415-555-0191', 'casey.nguyen@blossompayroll.example', '2026-12-01', 'active');
select setval('employees_id_seq', 13);

insert into employee_benefits (employee_id, benefit_id, status)
select e.id, b.id,
  case
    when b.id = 5 and e.retirement_rate > 0 then 'enrolled'
    when b.id = 5 then 'eligible'
    when e.status = 'on_leave' and b.id in (1, 2, 3) then 'enrolled'
    when e.hire_date > '2026-10-01' and b.id in (1, 2) then 'eligible'
    else 'enrolled'
  end
from employees e
cross join benefits b;

insert into job_openings (id, title, department_id, pay_min, pay_max, status, summary) values
  (1, 'Line Cook', 3, 17.50, 19.00, 'open', 'Evening line cook for the wood oven and saute station. Weekend availability required.'),
  (2, 'Server', 2, 15.00, 16.00, 'open', 'Dinner server. Tip pool participation. Two closing shifts a week.');
select setval('job_openings_id_seq', 2);

insert into candidates (id, opening_id, first_name, last_name, email, phone, stage, notes) values
  (1, 1, 'Morgan', 'Ellis', 'morgan.ellis@example.com', '415-555-0211', 'interview', 'Strong saute background. Second interview Thursday.'),
  (2, 1, 'Ana', 'Ruiz', 'ana.ruiz@example.com', '415-555-0218', 'applied', 'Applied Friday. Available nights and weekends.'),
  (3, 2, 'Ben', 'Cho', 'ben.cho@example.com', '415-555-0224', 'offer', 'Offer drafted at $15.50. Waiting on a start date.'),
  (4, 2, 'Leah', 'Grant', 'leah.grant@example.com', '415-555-0230', 'interview', 'Floor trial scheduled for Sunday brunch.');
select setval('candidates_id_seq', 4);

insert into onboarding_tasks (employee_id, title, detail, done, sort_order)
select 13, title, detail, done, sort_order
from (values
  ('Handbook acknowledgment', 'Signed the employee handbook and code of conduct.', true, 1),
  ('Clock-in profile', 'Clock-in profile created and first punch watched.', true, 2),
  ('Uniform and name pin', 'Uniform issued and name pin confirmed.', true, 3),
  ('Safety walkthrough', 'Exits, extinguishers, first aid, and chemical cabinet reviewed.', true, 4),
  ('Shadow shifts', 'Two prep shadow shifts with the trainer.', false, 5),
  ('Benefits election', 'Medical, dental, and PTO eligibility reviewed.', false, 6),
  ('401(k) election', 'Contribution choice recorded. Blossom adds 3% only if Casey contributes.', false, 7),
  ('Direct deposit', 'Payroll deposit details confirmed.', false, 8)
) as tasks(title, detail, done, sort_order);

update pay_stubs
set eligible_wages = regular_pay + overtime_pay,
    retirement_rate = employees.retirement_rate,
    retirement_employee = round((regular_pay + overtime_pay) * employees.retirement_rate, 2),
    retirement_employer = case when employees.retirement_rate > 0 then round((regular_pay + overtime_pay) * 0.03, 2) else 0 end,
    withholding = round((gross_pay - round((regular_pay + overtime_pay) * employees.retirement_rate, 2)) * employees.withholding_rate, 2),
    net_pay = gross_pay
      - round((gross_pay - round((regular_pay + overtime_pay) * employees.retirement_rate, 2)) * employees.withholding_rate, 2)
      - round((regular_pay + overtime_pay) * employees.retirement_rate, 2)
from employees
where employees.id = pay_stubs.employee_id;

update pay_runs
set gross_total = totals.gross_total,
    net_total = totals.net_total
from (
  select pay_run_id, sum(gross_pay) as gross_total, sum(net_pay) as net_total
  from pay_stubs
  group by pay_run_id
) as totals
where pay_runs.id = totals.pay_run_id;
