-- Workforce scheduling: shift types, open shifts, audit history, fair scheduling, and claim reviews.
alter table shifts add column if not exists shift_type text not null default 'standard';
alter table shifts add column if not exists status text not null default 'scheduled';

update companies set shift_swap_enabled = true where id = 1;

create table if not exists open_shifts (
  id serial primary key,
  company_id integer not null references companies(id),
  department_id integer not null references departments(id),
  shift_date date not null,
  start_time time not null,
  end_time time not null,
  shift_type text not null default 'standard',
  notes text not null default '',
  status text not null default 'open',
  posted_by_sub text not null default '',
  posted_by_name text not null default 'Manager',
  claimed_by_employee_id integer references employees(id),
  created_at timestamptz not null default now()
);

create table if not exists schedule_audit_events (
  id serial primary key,
  company_id integer not null references companies(id),
  actor_sub text not null default '',
  actor_email text not null default '',
  actor_name text not null default '',
  via_proxy boolean not null default false,
  acting_as_employee_id integer,
  action text not null,
  shift_id integer,
  employee_id integer,
  reason text not null default '',
  before_values text not null default '{}',
  after_values text not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists rotation_templates (
  id serial primary key,
  company_id integer not null references companies(id),
  name text not null,
  pattern text not null,
  created_at timestamptz not null default now()
);

create table if not exists fair_scheduling_settings (
  company_id integer primary key references companies(id),
  notice_hours integer not null default 336,
  premium_hours numeric(6, 2) not null default 1,
  max_weekly_hours numeric(6, 2) not null default 40,
  min_rest_hours numeric(6, 2) not null default 10
);

create table if not exists fair_scheduling_incidents (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  shift_id integer,
  change_type text not null,
  reason text not null,
  employee_initiated boolean not null default false,
  notice_hours numeric(8, 2) not null default 0,
  notified_at timestamptz not null default now(),
  premium_owed boolean not null default false,
  premium_hours numeric(6, 2) not null default 0,
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists shift_claim_reviews (
  id serial primary key,
  company_id integer not null references companies(id),
  open_shift_id integer,
  request_id integer,
  employee_id integer not null references employees(id),
  kind text not null,
  status text not null default 'pending',
  violations text not null default '[]',
  created_at timestamptz not null default now()
);

insert into fair_scheduling_settings (company_id, notice_hours, premium_hours, max_weekly_hours, min_rest_hours)
select id, 336, 1, 40, 10 from companies
where not exists (select 1 from fair_scheduling_settings s where s.company_id = companies.id);

insert into rotation_templates (company_id, name, pattern)
select 1, 'Front of House close rotation',
  '[{"dayOffset":0,"start":"15:00","end":"22:00","shiftType":"standard"},{"dayOffset":1,"start":"15:00","end":"22:00","shiftType":"standard"},{"dayOffset":2,"start":"15:00","end":"22:00","shiftType":"standard"},{"dayOffset":3,"start":"16:00","end":"22:00","shiftType":"on_call"}]'
where exists (select 1 from companies where id = 1)
  and not exists (select 1 from rotation_templates where company_id = 1 and name = 'Front of House close rotation');

create index if not exists schedule_audit_events_company_idx
  on schedule_audit_events (company_id, created_at desc);
create index if not exists fair_scheduling_incidents_company_idx
  on fair_scheduling_incidents (company_id, created_at desc);
create index if not exists open_shifts_company_date_idx
  on open_shifts (company_id, shift_date, status);
