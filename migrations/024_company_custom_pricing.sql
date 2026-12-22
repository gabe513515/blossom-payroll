-- Super Admin custom monthly pricing per company.
-- Compatible with PostgreSQL and SQLite. Null price means the company uses the standard plan price.

alter table companies add column if not exists custom_monthly_price_cents integer;
alter table companies add column if not exists custom_pricing_note text not null default '';
