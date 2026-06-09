-- Lightspeed K-Series: Supabase-native directory + sync mirrors (no Firebase RTDB for these paths).
-- Staff rows gate Admin Integrations (replaces RTDB users/{uid} reads for requireIntegrationsActor).
-- Populate integration_staff_users (Firebase uid in user_uid) for super-admins / staff with integrations access.

create table if not exists public.companies_directory (
  id text primary key,
  display_name text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.companies_directory disable row level security;

create table if not exists public.integration_staff_users (
  user_uid text primary key,
  is_super_admin boolean not null default false,
  staff_active boolean not null default false,
  staff_payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.integration_staff_users disable row level security;

create table if not exists public.lightspeed_stock_products (
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  product_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_key, subsite_key, product_id)
);

create index if not exists lightspeed_stock_products_company_idx
  on public.lightspeed_stock_products (company_id);

alter table public.lightspeed_stock_products disable row level security;

create table if not exists public.lightspeed_pos_bills (
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  bill_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_key, subsite_key, bill_id)
);

create index if not exists lightspeed_pos_bills_company_idx
  on public.lightspeed_pos_bills (company_id);

alter table public.lightspeed_pos_bills disable row level security;

comment on table public.integration_staff_users is
  'Edge admin gate for Lightspeed K: set is_super_admin or staff_payload (adminStaff.pages includes integrations). user_uid = Firebase Auth uid (app sign-in).';
