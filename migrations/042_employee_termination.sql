-- Employer employee termination / offboarding workflow
alter table employees drop constraint if exists employees_status_check;
alter table employees add constraint employees_status_check
  check (status in ('active', 'on_leave', 'inactive', 'terminated'));

alter table employees add column if not exists terminated_at date;
alter table employees add column if not exists termination_type text not null default '';
alter table employees add column if not exists termination_reason text not null default '';
alter table employees add column if not exists include_in_final_pay boolean not null default false;
alter table employees add column if not exists rehired_at date;
