alter table companies add column if not exists stripe_customer_id text;
alter table companies add column if not exists stripe_subscription_id text;
alter table companies add column if not exists plan_tier text;
alter table companies add column if not exists subscription_status text;
alter table companies add column if not exists current_period_end timestamptz;

create unique index if not exists companies_stripe_customer_id_key
  on companies (stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists companies_stripe_subscription_id_key
  on companies (stripe_subscription_id)
  where stripe_subscription_id is not null;
