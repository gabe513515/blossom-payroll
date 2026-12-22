create table companies (
  id serial primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table company_admins (
  company_id integer not null references companies(id),
  sub text not null,
  email text not null default '',
  primary key (company_id, sub),
  unique (sub)
);

insert into companies (id, name) values (1, 'Sample Employer');
select setval('companies_id_seq', 1);

insert into company_admins (company_id, sub, email)
values (1, 'user:dev', 'dev@example.com');

alter table departments add column if not exists company_id integer references companies(id);
alter table employees add column if not exists company_id integer references companies(id);
alter table policies add column if not exists company_id integer references companies(id);
alter table benefits add column if not exists company_id integer references companies(id);
alter table pay_runs add column if not exists company_id integer references companies(id);
alter table job_openings add column if not exists company_id integer references companies(id);

update departments set company_id = 1 where company_id is null;
update employees set company_id = 1 where company_id is null;
update policies set company_id = 1 where company_id is null;
update benefits set company_id = 1 where company_id is null;
update pay_runs set company_id = 1 where company_id is null;
update job_openings set company_id = 1 where company_id is null;

alter table departments alter column company_id set not null;
alter table employees alter column company_id set not null;
alter table policies alter column company_id set not null;
alter table benefits alter column company_id set not null;
alter table pay_runs alter column company_id set not null;
alter table job_openings alter column company_id set not null;

do $$
declare
  constraint_name text;
  table_name text;
begin
  for constraint_name, table_name in
    select c.conname, c.conrelid::regclass::text
    from pg_constraint c
    where c.contype = 'u'
      and c.conrelid::regclass::text in ('departments', 'employees', 'pay_runs')
  loop
    execute format('alter table %I drop constraint %I', table_name, constraint_name);
  end loop;
end $$;

alter table departments add constraint departments_company_name_key unique (company_id, name);
alter table employees add constraint employees_company_email_key unique (company_id, email);
alter table pay_runs add constraint pay_runs_company_period_key unique (company_id, period_start, period_end, pay_frequency);

create index departments_company_idx on departments (company_id);
create index employees_company_idx on employees (company_id);
create index policies_company_idx on policies (company_id);
create index benefits_company_idx on benefits (company_id);
create index pay_runs_company_idx on pay_runs (company_id);
create index job_openings_company_idx on job_openings (company_id);
