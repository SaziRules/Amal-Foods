-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.
-- Last updated: 2026-12-27 (added notification_batches, notification_sends)

CREATE TABLE public.orders (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  customer_name text NOT NULL,
  phone_number text NOT NULL,
  email text,
  branch text NOT NULL,
  items jsonb NOT NULL,
  total numeric NOT NULL,
  status text DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'processed'::text, 'packed'::text, 'collected'::text, 'cancelled'::text])),
  created_at timestamp with time zone DEFAULT now(),
  payment_method text DEFAULT 'Cash on Collection'::text CHECK (payment_method = ANY (ARRAY['Cash on Collection'::text, 'EFT before Collection'::text])),
  address text,
  payment_status text DEFAULT 'unpaid'::text,
  region text,
  cell_number text,
  order_number text UNIQUE,
  CONSTRAINT orders_pkey PRIMARY KEY (id)
);
CREATE TABLE public.products (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  price numeric NOT NULL,
  unit text,
  image_url text,
  available boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT products_pkey PRIMARY KEY (id)
);
CREATE TABLE public.branches (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  address text,
  phone text,
  region text,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT branches_pkey PRIMARY KEY (id)
);
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  role text DEFAULT 'customer'::text CHECK (role = ANY (ARRAY['owner'::text, 'manager'::text, 'customer'::text])),
  branch text CHECK (branch = ANY (ARRAY['durban'::text, 'joburg'::text])),
  created_at timestamp with time zone DEFAULT now(),
  name text,
  email text,
  password text,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id)
);
CREATE TABLE public.managers (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  created_at timestamp with time zone DEFAULT now(),
  name text NOT NULL,
  email text NOT NULL,
  password text NOT NULL,
  branch text NOT NULL,
  role text DEFAULT 'manager'::text,
  CONSTRAINT managers_pkey PRIMARY KEY (id)
);
CREATE TABLE public.customers (
  id uuid NOT NULL,
  email text UNIQUE,
  name text,
  surname text,
  phone text,
  street text,
  city text,
  avatar_url text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT customers_pkey PRIMARY KEY (id),
  CONSTRAINT customers_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id)
);
CREATE TABLE public.campaign_sends (
  date date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  CONSTRAINT campaign_sends_pkey PRIMARY KEY (date)
);
CREATE TABLE public.order_number_seq (
  year text NOT NULL,
  last_seq integer NOT NULL,
  CONSTRAINT order_number_seq_pkey PRIMARY KEY (year)
);
CREATE TABLE public.campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  subject text NOT NULL,
  audience text,
  segment text,
  status text NOT NULL DEFAULT 'sent'::text,
  recipients integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  open_rate numeric NOT NULL DEFAULT 0,
  click_rate numeric NOT NULL DEFAULT 0,
  sent_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT campaigns_pkey PRIMARY KEY (id)
);
CREATE TABLE public.notification_batches (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('reminder', 'ready')),
  subject text NOT NULL,
  total_eligible integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'complete')),
  created_by text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT notification_batches_pkey PRIMARY KEY (id)
);
CREATE TABLE public.notification_sends (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  batch_id uuid REFERENCES public.notification_batches(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('reminder', 'ready')),
  email text NOT NULL,
  customer_name text,
  order_number text,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  sent_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT notification_sends_pkey PRIMARY KEY (id)
);
-- Indexes on notification_sends
-- CREATE INDEX notification_sends_type_email_idx        ON public.notification_sends(type, email);
-- CREATE INDEX notification_sends_type_email_order_idx  ON public.notification_sends(type, email, order_number);
-- CREATE INDEX notification_sends_sent_at_idx           ON public.notification_sends(sent_at);