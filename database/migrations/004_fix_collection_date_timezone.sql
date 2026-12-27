-- One-shot correction for the timezone bug in app/schedule/page.tsx
-- where selectedDate.toISOString().split('T')[0] stored every booking
-- one day earlier than the customer selected (local SAST midnight -> UTC).
--
-- All rows in collection_schedules written before the frontend fix is
-- deployed are off by exactly -1 day and must be shifted +1 day.
--
-- RUN THIS ONCE, AFTER the corrected build is live in production.
-- Running it twice would push every booking two days forward.
--
-- Sanity check first (expected: all rows written before the deploy):
--   select count(*) from collection_schedules;
--
-- Rollback if needed:
--   update collection_schedules
--   set collection_date = collection_date - interval '1 day';

begin;

update collection_schedules
set collection_date = collection_date + interval '1 day';

commit;
