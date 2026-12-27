-- Progressive discipline: corrective actions / write-ups with offense tiers and resulting levels.
create table if not exists corrective_actions (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  offense_tier text not null check (offense_tier in ('regular', 'moderate', 'serious')),
  offense_code text not null default '',
  resulting_level text not null check (resulting_level in ('level_1', 'level_2', 'level_3', 'terminated')),
  incident_date date not null,
  expires_on date not null,
  reason text not null,
  notes text not null default '',
  issued_by_name text not null default '',
  issued_by_sub text not null default '',
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists corrective_actions_company_employee_idx
  on corrective_actions (company_id, employee_id, incident_date desc, id desc);

-- Sample history for the demo company. Amara Okonkwo stays clear so My HR can show the empty standing.
insert into corrective_actions (
  company_id, employee_id, offense_tier, offense_code, resulting_level, incident_date, expires_on,
  reason, notes, issued_by_name, issued_by_sub
)
select 1, 6, 'regular', 'regular_tardiness', 'level_1', '2026-12-10', '2027-12-10',
       'Tardiness / Late Arrival or Early Departure',
       'Arrived 25 minutes after the scheduled start and did not call ahead.',
       'Marcus Chen', ''
where exists (select 1 from employees where id = 6 and company_id = 1)
  and not exists (
    select 1 from corrective_actions where company_id = 1 and employee_id = 6 and incident_date = '2026-12-10'
  );

insert into corrective_actions (
  company_id, employee_id, offense_tier, offense_code, resulting_level, incident_date, expires_on,
  reason, notes, issued_by_name, issued_by_sub
)
select 1, 4, 'regular', 'regular_sidework', 'level_1', '2025-11-02', '2026-11-02',
       'Incomplete Shift Duties / Sidework',
       'Closing checklist was incomplete. This action has since expired.',
       'Elena Vasquez', ''
where exists (select 1 from employees where id = 4 and company_id = 1)
  and not exists (
    select 1 from corrective_actions where company_id = 1 and employee_id = 4 and incident_date = '2025-11-02'
  );
