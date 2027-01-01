-- Payroll & Tax Power Pack:
-- 1. Off-cycle pay runs (custom pay_date, tax_year, supplemental_method, off_cycle_reason, partial regular unique index)
-- 2. Multi-location & department cost centers (location_code, state_code, minimum_wage, cost_center_code)
-- 3. Cash & charged tip reporting + tip-credit flags on employees, timesheets, and pay_stubs
-- 4. Employee SSN last-4 fallback for W-2 / 1099-NEC vault masking

alter table pay_runs add column if not exists pay_date date;
alter table pay_runs add column if not exists off_cycle_reason text not null default '';
alter table pay_runs add column if not exists supplemental_method text not null default 'standard';
alter table pay_runs add column if not exists tax_year integer;

alter table pay_runs drop constraint if exists pay_runs_company_period_key;
drop index if exists pay_runs_company_period_key;
create unique index if not exists pay_runs_regular_period_key
  on pay_runs (company_id, period_start, period_end, pay_frequency)
  where run_kind = 'regular' and status <> 'voided';

alter table departments add column if not exists cost_center_code text not null default '';
alter table departments add column if not exists description text not null default '';

alter table company_worksites add column if not exists location_code text not null default '';
alter table company_worksites add column if not exists state_code text not null default '';
alter table company_worksites add column if not exists minimum_wage numeric(8, 2);

alter table employees add column if not exists is_tipped boolean not null default false;
alter table employees add column if not exists cost_center_code text not null default '';
alter table employees add column if not exists ssn_last4 text not null default '';

alter table timesheets add column if not exists cash_tips numeric(10, 2) not null default 0;
alter table timesheets add column if not exists charged_tips numeric(10, 2) not null default 0;
alter table timesheets add column if not exists department_id integer;

alter table pay_stubs add column if not exists cash_tips numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists charged_tips numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists worksite_id integer;
alter table pay_stubs add column if not exists department_id integer;
alter table pay_stubs add column if not exists off_cycle_note text not null default '';

create index if not exists pay_stubs_worksite_dept_idx
  on pay_stubs (pay_run_id, worksite_id, department_id);
