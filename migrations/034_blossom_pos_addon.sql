-- Blossom POS + P&L + Daily Restock add-on.
-- Idempotent so Render builds and local SQLite can re-run safely.

alter table companies add column if not exists pos_addon_active boolean not null default false;
alter table companies add column if not exists pos_stripe_subscription_id text;
alter table companies add column if not exists pos_stripe_account_id text;
alter table companies add column if not exists pos_stripe_charges_enabled boolean not null default false;
alter table companies add column if not exists pos_stripe_payouts_enabled boolean not null default false;
alter table companies add column if not exists pos_tax_rate_bps integer not null default 825;
alter table companies add column if not exists pos_terms_accepted_at timestamptz;

alter table employees add column if not exists pos_cashier boolean not null default false;

create unique index if not exists companies_pos_stripe_subscription_id_key
  on companies (pos_stripe_subscription_id)
  where pos_stripe_subscription_id is not null;

create unique index if not exists companies_pos_stripe_account_id_key
  on companies (pos_stripe_account_id)
  where pos_stripe_account_id is not null;

create table if not exists pos_items (
  id serial primary key,
  company_id integer not null references companies(id),
  sku text not null default '',
  name text not null,
  category text not null default 'General',
  sale_price_cents integer not null default 0,
  cost_cents integer not null default 0,
  stock_qty integer not null default 0,
  par_level integer not null default 0,
  reorder_point integer not null default 0,
  supplier_name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pos_items_company_sku_key
  on pos_items (company_id, sku)
  where sku <> '';

create index if not exists pos_items_company_idx on pos_items (company_id, active);

create table if not exists pos_sales (
  id serial primary key,
  company_id integer not null references companies(id),
  cashier_sub text not null default '',
  receipt_number text not null,
  payment_method text not null,
  status text not null,
  subtotal_cents integer not null default 0,
  discount_cents integer not null default 0,
  tax_cents integer not null default 0,
  tip_cents integer not null default 0,
  total_cents integer not null default 0,
  cogs_cents integer not null default 0,
  gross_profit_cents integer not null default 0,
  stripe_payment_intent_id text,
  stripe_checkout_session_id text,
  customer_email text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists pos_sales_company_receipt_key
  on pos_sales (company_id, receipt_number);

create index if not exists pos_sales_company_created_idx on pos_sales (company_id, created_at);

create table if not exists pos_sale_items (
  id serial primary key,
  sale_id integer not null references pos_sales(id),
  item_id integer references pos_items(id),
  item_name text not null,
  sku text not null default '',
  qty integer not null,
  unit_price_cents integer not null,
  unit_cost_cents integer not null default 0,
  line_total_cents integer not null,
  line_cogs_cents integer not null default 0
);

create index if not exists pos_sale_items_sale_idx on pos_sale_items (sale_id);

create table if not exists pos_restock_orders (
  id serial primary key,
  company_id integer not null references companies(id),
  item_id integer not null references pos_items(id),
  qty_ordered integer not null,
  unit_cost_cents integer not null default 0,
  supplier_name text not null default '',
  status text not null default 'ordered',
  ordered_at timestamptz not null default now(),
  received_at timestamptz
);

create index if not exists pos_restock_orders_company_idx on pos_restock_orders (company_id, status);
