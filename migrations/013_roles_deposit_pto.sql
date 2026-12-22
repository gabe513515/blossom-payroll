alter table employees add column if not exists app_role text not null default 'employee';
alter table employees drop constraint if exists employees_app_role_check;
alter table employees add constraint employees_app_role_check check (app_role in ('manager', 'employee'));

alter table employees add column if not exists bank_routing text not null default '';
alter table employees add column if not exists bank_account text not null default '';
alter table employees add column if not exists bank_account_type text not null default 'checking';
alter table employees drop constraint if exists employees_bank_account_type_check;
alter table employees add constraint employees_bank_account_type_check check (bank_account_type in ('checking', 'savings'));

update employees
set app_role = 'manager'
where company_id = 1 and id in (1, 2);

create table if not exists pto_requests (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  starts_on date not null,
  ends_on date not null,
  status text not null check (status in ('pending', 'approved', 'declined')),
  note text not null default '',
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create index if not exists pto_requests_company_idx on pto_requests (company_id);
create index if not exists pto_requests_employee_idx on pto_requests (employee_id);
