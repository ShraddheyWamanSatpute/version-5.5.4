create table if not exists public.hospitality_integration_secrets (
  id text primary key,
  provider text not null check (provider in (
    'deliverect',
    'fourth',
    'harri',
    'mapal',
    'rekki',
    'vitamojo',
    'marketman'
  )),
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  client_id text null,
  username text null,
  account_id text null,
  api_key_label text null,
  api_key_enc text null,
  client_secret_enc text null,
  access_token_enc text null,
  refresh_token_enc text null,
  token_expiry bigint null,
  environment text null,
  auth_method text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (provider, company_id, site_key, subsite_key)
);

create index if not exists hospitality_integration_secrets_scope_idx
  on public.hospitality_integration_secrets (provider, company_id, site_key, subsite_key);

alter table public.hospitality_integration_secrets disable row level security;

comment on table public.hospitality_integration_secrets is
  'Encrypted server-side credentials for hospitality connectors. Raw secrets are never exposed to the frontend.';
