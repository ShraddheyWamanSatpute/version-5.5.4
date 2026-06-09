-- Generic settings KV store for integration/config paths.
-- Used to persist legacy paths like:
--   companies/<cid>/settings/<module>/integrations[/sites/<sid>[/subsites/<ssid>]]

create table if not exists public.settings_kv (
  id text primary key, -- the legacy path
  company_id text null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists settings_kv_company_idx on public.settings_kv(company_id);
create index if not exists settings_kv_site_idx on public.settings_kv(company_id, site_id);

alter table public.settings_kv enable row level security;

