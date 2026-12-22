-- Review & suggestion box submissions from visitors and signed-in users.
-- Idempotent and additive so Render builds and local SQLite can apply it safely.

create table if not exists site_feedback (
  id serial primary key,
  category text not null default 'suggestion',
  rating integer,
  message text not null,
  submitter_name text not null default '',
  submitter_email text not null default '',
  submitter_kind text not null default 'visitor',
  submitter_role text not null default '',
  company_id integer,
  company_name text not null default '',
  page_url text not null default '',
  user_agent text not null default '',
  email_status text not null default 'pending',
  email_detail text not null default '',
  created_at timestamptz not null default now()
);
