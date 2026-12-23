-- Demo / free switch help requests from the homepage and the public calculator.
-- Idempotent and additive so Render builds and local SQLite can apply it safely.

create table if not exists site_leads (
  id serial primary key,
  name text not null default '',
  email text not null default '',
  business_name text not null default '',
  team_size text not null default '',
  contact_preference text not null default '',
  note text not null default '',
  source_page text not null default '',
  user_agent text not null default '',
  email_status text not null default 'pending',
  email_detail text not null default '',
  created_at timestamptz not null default now()
);
