-- Extend the notification type check constraints to allow a new
-- 'date_correction' type used by the one-off booking date correction
-- email sent after the timezone bug was fixed. See:
-- app/api/admin/notifications/send-corrections/route.ts

alter table notification_batches
  drop constraint if exists notification_batches_type_check;

alter table notification_batches
  add constraint notification_batches_type_check
  check (type in ('reminder', 'ready', 'date_correction'));

alter table notification_sends
  drop constraint if exists notification_sends_type_check;

alter table notification_sends
  add constraint notification_sends_type_check
  check (type in ('reminder', 'ready', 'date_correction'));
