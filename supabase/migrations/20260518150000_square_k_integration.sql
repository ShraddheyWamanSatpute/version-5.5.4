-- Square POS integration (mirrors Lightspeed K pattern).

create table if not exists public.square_k_operator_oauth (
  id text primary key,
  company_id text not null,
  site_id text not null default 'default',
  subsite_id text not null default 'default',
  client_id text not null,
  client_secret text null,
  redirect_uri text null,
  scope text null,
  environment text null default 'production' check (environment is null or environment in ('production', 'trial')),
  updated_at timestamptz not null default now(),
  updated_by_uid text null
);

create index if not exists square_k_operator_oauth_company_idx on public.square_k_operator_oauth (company_id);

alter table public.square_k_operator_oauth disable row level security;

create table if not exists public.square_stock_products (
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  product_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_key, subsite_key, product_id)
);

create index if not exists square_stock_products_company_idx on public.square_stock_products (company_id);

alter table public.square_stock_products disable row level security;

create table if not exists public.square_pos_bills (
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  bill_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_key, subsite_key, bill_id)
);

create index if not exists square_pos_bills_company_idx on public.square_pos_bills (company_id);

alter table public.square_pos_bills disable row level security;

comment on table public.square_k_operator_oauth is
  'Per company/site/subsite Square OAuth application credentials for square-k Edge Function.';
