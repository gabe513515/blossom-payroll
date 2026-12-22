create table app_admins (
  id integer primary key check (id = 1),
  sub text not null unique,
  claimed_at timestamptz not null default now()
);
