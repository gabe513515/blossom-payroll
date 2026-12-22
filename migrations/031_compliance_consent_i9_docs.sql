-- Wave 4: recorded Terms/Privacy consent, GPS notice, official Form I-9 uploads,
-- and complete W-4 elections. Idempotent so Render builds can re-run migrations safely.

alter table password_accounts add column if not exists terms_accepted_at timestamptz;
alter table password_accounts add column if not exists terms_version text not null default '';

create table if not exists user_consents (
  email text primary key,
  terms_accepted_at timestamptz,
  terms_version text not null default '',
  updated_at timestamptz not null default now()
);

alter table employees add column if not exists gps_notice_acknowledged_at timestamptz;

alter table employee_onboarding add column if not exists i9_official_pdf_filename text not null default '';
alter table employee_onboarding add column if not exists i9_official_pdf_mime text not null default '';
alter table employee_onboarding add column if not exists i9_official_pdf_data text not null default '';
alter table employee_onboarding add column if not exists i9_official_pdf_uploaded_at timestamptz;
alter table employee_onboarding add column if not exists i9_official_pdf_byte_size integer not null default 0;

alter table employee_onboarding add column if not exists w4_multiple_jobs boolean not null default false;
alter table employee_onboarding add column if not exists w4_dependents_amount numeric(10, 2) not null default 0;
alter table employee_onboarding add column if not exists w4_other_income numeric(10, 2) not null default 0;
alter table employee_onboarding add column if not exists w4_deductions numeric(10, 2) not null default 0;
alter table employee_onboarding add column if not exists w4_exempt boolean not null default false;
alter table employee_onboarding add column if not exists w4_completed_at timestamptz;

update employee_onboarding
set w4_completed_at = coalesce(w4_completed_at, details_completed_at)
where w4_filing_status <> '' and w4_completed_at is null;
