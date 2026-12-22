-- Annual billing interval and bundled POS checkout metadata.
-- Idempotent so Render builds and local SQLite can re-run safely.

alter table companies add column if not exists billing_interval text not null default 'month';
alter table companies add column if not exists pos_billing_interval text not null default 'month';
