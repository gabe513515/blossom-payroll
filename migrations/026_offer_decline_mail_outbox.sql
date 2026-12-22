-- Offer decline/deny decisions and a durable mail outbox for preview delivery.

alter table hire_offers add column if not exists decline_reason text not null default '';
alter table hire_offers add column if not exists declined_at timestamptz;
alter table hire_offers add column if not exists decided_at timestamptz;

alter table employee_onboarding add column if not exists decline_reason text not null default '';

create table if not exists mail_outbox (
  id serial primary key,
  recipient text not null,
  subject text not null,
  body text not null,
  html text not null default '',
  status text not null,
  provider text not null default 'none',
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists mail_outbox_recipient_idx on mail_outbox (recipient, created_at);
