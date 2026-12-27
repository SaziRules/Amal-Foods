-- Extend the notification_sends type check constraint to allow a new
-- 'booking_confirmation' type. Per-booking confirmation emails sent by
-- POST /api/schedule-collection now log a row here so the admin
-- NotificationsPanel budget gauge reflects true Brevo usage.
--
-- notification_batches is not touched because booking confirmations
-- are per-send, not batched.

alter table notification_sends
  drop constraint if exists notification_sends_type_check;

alter table notification_sends
  add constraint notification_sends_type_check
  check (type in ('reminder', 'ready', 'date_correction', 'booking_confirmation'));
