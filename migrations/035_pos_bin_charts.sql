-- Optional Bin Charts & Food Waste Control for Blossom POS.
-- Idempotent so Render builds and local SQLite can re-run safely.

create table if not exists pos_bin_settings (
  company_id integer primary key references companies(id),
  bin_charts_enabled boolean not null default false,
  bin_lookback_days integer not null default 28,
  bin_safety_buffer_pct integer not null default 0,
  bin_open_hour integer not null default 5,
  bin_close_hour integer not null default 22,
  updated_at timestamptz not null default now()
);

create table if not exists pos_bin_prep_logs (
  id serial primary key,
  company_id integer not null references companies(id),
  item_id integer not null references pos_items(id),
  log_date date not null,
  hour_of_day integer not null,
  recommended_par integer not null default 0,
  prepped_qty integer not null default 0,
  waste_qty integer not null default 0,
  unit_cost_cents integer not null default 0,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists pos_bin_prep_logs_company_date_idx
  on pos_bin_prep_logs (company_id, log_date, hour_of_day);

create index if not exists pos_bin_prep_logs_company_item_idx
  on pos_bin_prep_logs (company_id, item_id);
