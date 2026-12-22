-- Wave 3: public careers links, automatic payroll, promo codes, and I-9 checklist tasks.
-- Idempotent so Render builds can re-run migrations safely.

alter table companies add column if not exists careers_slug text;
alter table companies add column if not exists auto_payroll_enabled boolean not null default false;
alter table companies add column if not exists auto_payroll_run_day integer not null default 1;
alter table companies add column if not exists last_auto_payroll_check_at timestamptz;
alter table companies add column if not exists auto_payroll_paused_reason text not null default '';
alter table companies add column if not exists auto_payroll_next_run_on date;

update companies
set careers_slug = lower(replace(replace(replace(name, ' ', '-'), '''', ''), '.', '')) || '-' || id
where careers_slug is null or careers_slug = '';

create unique index if not exists companies_careers_slug_idx on companies (careers_slug);

create table if not exists promo_codes (
  code text primary key,
  percent_off integer not null,
  duration text not null default 'once',
  active boolean not null default true,
  note text not null default ''
);

insert into promo_codes (code, percent_off, duration, active, note)
select 'LAUNCH50', 50, 'once', true, 'Manual launch code. 50% off the first month when entered at checkout.'
where not exists (select 1 from promo_codes where code = 'LAUNCH50');

insert into onboarding_tasks (employee_id, title, detail, done, sort_order)
select e.id,
       'I-9 Verification',
       'Manager reviews Form I-9 Section 1 and verifies Section 2 documents.',
       case when o.i9_status = 'verified' then true else false end,
       0
from employees e
left join employee_onboarding o on o.employee_id = e.id
where not exists (
  select 1 from onboarding_tasks t
  where t.employee_id = e.id and t.title = 'I-9 Verification'
);
