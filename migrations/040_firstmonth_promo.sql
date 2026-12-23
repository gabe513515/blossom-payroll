-- FIRSTMONTH: 1 month free for new companies. 100% off the first billing cycle (Stripe duration "once").
-- Unlike ADMINKEY12 (100% off, forever), this does not unlock a company without checkout.
-- Idempotent so Render builds can re-run migrations safely.

insert into promo_codes (code, percent_off, duration, active, note)
values ('FIRSTMONTH', 100, 'once', true, 'First month free for new companies. 100% off the first month on monthly billing.')
on conflict (code) do update set
  percent_off = excluded.percent_off,
  duration = excluded.duration,
  active = excluded.active,
  note = excluded.note;
