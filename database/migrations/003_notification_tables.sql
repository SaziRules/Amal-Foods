create table notification_batches (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('reminder', 'ready')),
  subject text not null,
  total_eligible int not null default 0,
  sent_count int not null default 0,
  failed_count int not null default 0,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'complete')),
  created_by text,
  created_at timestamptz not null default now()
);

create table notification_sends (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references notification_batches(id) on delete set null,
  type text not null check (type in ('reminder', 'ready')),
  email text not null,
  customer_name text,
  order_number text,
  status text not null default 'sent' check (status in ('sent', 'failed')),
  sent_at timestamptz not null default now()
);

create index notification_sends_type_email_idx
  on notification_sends(type, email);
create index notification_sends_type_email_order_idx
  on notification_sends(type, email, order_number);
create index notification_sends_sent_at_idx
  on notification_sends(sent_at);
