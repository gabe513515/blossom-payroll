-- Scanner-safe email confirmation: keep the click token, and add a 6-digit code
-- so Gmail/Outlook/Apple Mail previews and mobile in-app browsers cannot burn
-- the only way to confirm an account.

alter table password_accounts add column if not exists verify_code_hash text;
