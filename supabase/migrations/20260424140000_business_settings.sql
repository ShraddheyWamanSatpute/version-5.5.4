-- Business settings table (used by SettingsContext / Settings pages)

create table if not exists public.business_settings (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists business_settings_company_idx on public.business_settings(company_id);

