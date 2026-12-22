-- Wave 2: shift swap/drop, PTO balances, payroll deductions, and missed-punch alerts.
-- Idempotent so Render builds can re-run migrations safely.

alter table companies add column if not exists shift_swap_enabled boolean not null default false;
alter table companies add column if not exists shift_swap_requires_manager boolean not null default true;
alter table companies add column if not exists missed_clock_out_hours numeric(5, 2) not null default 12;

alter table pay_stubs add column if not exists other_deductions numeric(10, 2) not null default 0;

alter table pto_requests add column if not exists hours numeric(8, 2) not null default 0;

create table if not exists company_pto_policies (
  company_id integer primary key references companies(id),
  annual_hours numeric(8, 2) not null default 80,
  hours_per_day numeric(5, 2) not null default 8,
  updated_at timestamptz not null default now()
);

create table if not exists employee_pto_balances (
  employee_id integer primary key references employees(id),
  company_id integer not null references companies(id),
  balance_hours numeric(8, 2) not null default 80,
  updated_at timestamptz not null default now()
);

create table if not exists shift_requests (
  id serial primary key,
  company_id integer not null references companies(id),
  shift_id integer not null references shifts(id),
  kind text not null,
  from_employee_id integer not null references employees(id),
  to_employee_id integer,
  target_shift_id integer,
  status text not null default 'pending',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists employee_pto_balances_company_idx on employee_pto_balances (company_id);
create index if not exists shift_requests_company_idx on shift_requests (company_id, status);
create index if not exists shift_requests_shift_idx on shift_requests (shift_id);

insert into company_pto_policies (company_id)
select c.id from companies c
where not exists (select 1 from company_pto_policies p where p.company_id = c.id);

insert into employee_pto_balances (employee_id, company_id, balance_hours)
select e.id, e.company_id, 80
from employees e
where not exists (select 1 from employee_pto_balances b where b.employee_id = e.id);
