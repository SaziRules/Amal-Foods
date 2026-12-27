create table collection_schedules (
  id              uuid primary key default gen_random_uuid(),
  order_number    text not null,
  location        text not null,
  collection_date date not null,
  time_slot       text,
  created_at      timestamptz default now()
);

alter table collection_schedules enable row level security;

create policy "Anyone can book a collection slot"
  on collection_schedules for insert
  to public
  with check (true);

create policy "Authenticated can read all schedules"
  on collection_schedules for select
  to authenticated
  using (true);
