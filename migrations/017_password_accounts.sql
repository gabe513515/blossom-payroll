create table if not exists password_accounts (
  id serial primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  email_verified boolean not null default false,
  verify_token_hash text,
  verify_expires_at timestamptz,
  created_at timestamptz not null default now()
);
