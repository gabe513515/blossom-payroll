-- Welcome email guard, plus a guarantee that ADMINKEY12 and FIRSTMONTH are active.
-- Idempotent and additive so Render builds and local SQLite can apply it safely.

alter table companies add column if not exists welcome_email_sent_at timestamptz;

insert into promo_codes (code, percent_off, duration, active, note)
values ('ADMINKEY12', 100, 'forever', true, 'Founder complimentary full-access promo code')
on conflict (code) do update set
  percent_off = excluded.percent_off,
  duration = excluded.duration,
  active = excluded.active,
  note = excluded.note;

insert into promo_codes (code, percent_off, duration, active, note)
values ('FIRSTMONTH', 100, 'once', true, 'First month free for new companies. 100% off the first month on monthly billing only.')
on conflict (code) do update set
  percent_off = excluded.percent_off,
  duration = excluded.duration,
  active = excluded.active,
  note = excluded.note;
