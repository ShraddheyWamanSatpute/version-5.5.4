create table if not exists public.stock_suppliers (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.stock_measures (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.stock_courses (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.stock_purchases (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.purchase_orders (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.par_level_profiles (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_stock_suppliers_scope
  on public.stock_suppliers (company_id, site_id, subsite_id);

create index if not exists idx_stock_measures_scope
  on public.stock_measures (company_id, site_id, subsite_id);

create index if not exists idx_stock_courses_scope
  on public.stock_courses (company_id, site_id, subsite_id);

create index if not exists idx_stock_purchases_scope
  on public.stock_purchases (company_id, site_id, subsite_id);

create index if not exists idx_purchase_orders_scope
  on public.purchase_orders (company_id, site_id, subsite_id);

create index if not exists idx_par_level_profiles_scope
  on public.par_level_profiles (company_id, site_id, subsite_id);
