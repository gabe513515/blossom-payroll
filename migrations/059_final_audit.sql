-- Final audit: session binding, idle timeout, tenant indexes, paystub statutory fields.
-- SQLite cannot ALTER COLUMN SET DEFAULT, so idle timeout is applied in application code.

alter table auth_sessions add column if not exists session_version integer not null default 1;
update auth_sessions set idle_timeout_minutes = 30 where idle_timeout_minutes = 0;

alter table timesheets add column if not exists job_code text not null default '';

alter table companies add column if not exists legal_address text not null default '';
alter table companies add column if not exists futa_credit_reduction numeric(8, 5) not null default 0;

create index if not exists company_specialists_sub_idx on company_specialists (sub, company_id);
create index if not exists wage_garnishments_company_employee_idx on wage_garnishments (company_id, employee_id);
create index if not exists supplemental_earnings_pending_idx on supplemental_earnings (company_id, employee_id);
create index if not exists employee_pay_rates_company_employee_idx on employee_pay_rates (company_id, employee_id);
