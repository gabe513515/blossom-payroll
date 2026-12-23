-- Check embedded payroll: link companies, employees, and pay runs to Check for ACH direct deposit and tax filing.
alter table companies add column if not exists check_company_id text;
alter table companies add column if not exists check_workplace_id text;
alter table companies add column if not exists check_onboarding_status text not null default 'not_started';
alter table companies add column if not exists check_bank_status text not null default 'not_started';
alter table companies add column if not exists check_tax_status text not null default 'not_started';
alter table companies add column if not exists check_updated_at timestamptz;

alter table employees add column if not exists check_employee_id text;

alter table pay_runs add column if not exists check_payroll_id text;
alter table pay_runs add column if not exists check_payroll_status text;

create index if not exists companies_check_company_idx on companies (check_company_id);
create index if not exists pay_runs_check_payroll_idx on pay_runs (check_payroll_id);
