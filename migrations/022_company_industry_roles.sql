-- Company industry and company-managed job roles.
-- Existing companies keep their current departments and employee titles.
-- New companies choose an industry at signup and receive starter roles for that industry.

alter table companies add column if not exists industry text not null default 'restaurant';

create table if not exists job_roles (
  id serial primary key,
  company_id integer not null references companies(id),
  name text not null,
  department_id integer references departments(id),
  default_pay_rate numeric(8, 2) not null default 16,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create index if not exists job_roles_company_idx on job_roles (company_id);

alter table employees add column if not exists role_id integer references job_roles(id);

insert into job_roles (company_id, name, department_id, default_pay_rate)
select e.company_id, e.role, min(e.department_id), round(avg(e.pay_rate), 2)
from employees e
where trim(e.role) <> ''
group by e.company_id, e.role
on conflict (company_id, name) do nothing;

update employees
set role_id = (
  select job_roles.id
  from job_roles
  where job_roles.company_id = employees.company_id
    and job_roles.name = employees.role
  limit 1
)
where role_id is null;
