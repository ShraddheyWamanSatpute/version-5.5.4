-- Lightspeed K-Series OAuth (replaces Firestore `pos_oauth_tokens` + `lightspeed_k_operator_oauth` for Edge Functions).
-- Requires public.pos_integration_settings from 20260422160000_non_admin_tables.sql (same migration chain).

create table if not exists public.pos_oauth_tokens (
  id text primary key,
  provider text not null,
  company_id text not null,
  site_id text not null default 'default',
  subsite_id text not null default 'default',
  environment text not null default 'production' check (environment in ('production', 'trial')),
  scope text null,
  access_token text not null,
  refresh_token text not null,
  token_type text not null default 'Bearer',
  expires_at_sec bigint not null,
  connected_at timestamptz null,
  updated_at timestamptz not null default now()
);

create index if not exists pos_oauth_tokens_provider_idx on public.pos_oauth_tokens (provider);
create index if not exists pos_oauth_tokens_company_idx on public.pos_oauth_tokens (company_id);

alter table public.pos_oauth_tokens disable row level security;

create table if not exists public.lightspeed_k_operator_oauth (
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

create index if not exists lightspeed_k_operator_oauth_company_idx on public.lightspeed_k_operator_oauth (company_id);

alter table public.lightspeed_k_operator_oauth disable row level security;
