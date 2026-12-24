-- Tier 1: reminder send log, real past-due/canceled dates, semimonthly & monthly pay
-- schedules, Texas SUTA estimates, Additional Medicare on stubs, contractor W-9 e-sign.

create table if not exists notification_send_log (
  id serial primary key,
  company_id integer not null references companies(id),
  kind text not null,
  step_key text not null,
  recipient text not null default '',
  sent_at timestamptz not null default now()
);

create unique index if not exists notification_send_log_key
  on notification_send_log (company_id, kind, step_key);

alter table companies add column if not exists past_due_at timestamptz;
alter table companies add column if not exists canceled_at timestamptz;

-- Existing past-due or canceled companies have no recorded date yet. Use the
-- current period end when it is in the past, otherwise the time of this migration.
update companies
set past_due_at = case
  when current_period_end is not null and current_period_end < now() then current_period_end
  else now()
end
where past_due_at is null and subscription_status in ('past_due', 'unpaid');

update companies
set canceled_at = case
  when current_period_end is not null and current_period_end < now() then current_period_end
  else now()
end
where canceled_at is null and subscription_status = 'canceled';

alter table companies drop constraint if exists companies_pay_schedule_check;
alter table companies add constraint companies_pay_schedule_check
  check (pay_schedule in ('weekly', 'biweekly', 'semimonthly', 'monthly'));

alter table employees drop constraint if exists employees_pay_frequency_check;
alter table employees add constraint employees_pay_frequency_check
  check (pay_frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly'));

alter table pay_runs drop constraint if exists pay_runs_pay_frequency_check;
alter table pay_runs add constraint pay_runs_pay_frequency_check
  check (pay_frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly', 'daily'));

alter table companies add column if not exists suta_rate numeric not null default 2.7;

alter table pay_stubs add column if not exists additional_medicare numeric;

create table if not exists contractor_w9 (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  legal_name text not null default '',
  business_name text not null default '',
  tax_classification text not null default 'individual',
  tin_type text not null default 'ssn',
  tin_encrypted text not null default '',
  tin_last4 text not null default '',
  address_line1 text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  signature text not null default '',
  signed_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists contractor_w9_employee_key on contractor_w9 (employee_id);
