-- Non-admin tables to remove remaining RTDB usage.

-- Bug reports submitted from the app UI
create table if not exists public.bug_reports (
  id text primary key,
  company_id text null,
  site_id text null,
  subsite_id text null,
  severity text null,
  status text null,
  title text null,
  area text null,
  reported_by_uid text null,
  reported_by_name text null,
  reported_by_email text null,
  page_path text null,
  user_agent text null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.bug_reports disable row level security;

create index if not exists bug_reports_company_site_idx on public.bug_reports (company_id, site_id);
create index if not exists bug_reports_created_idx on public.bug_reports (created_at desc);

-- Smoke test writes (replaces companies/<id>/__smoke/company/<runId>)
create table if not exists public.smoke_company_runs (
  id text primary key,
  company_id text not null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.smoke_company_runs disable row level security;
create index if not exists smoke_company_runs_company_idx on public.smoke_company_runs (company_id, created_at desc);

-- Public staff cards (replaces admin/staffCards/<uid>)
create table if not exists public.staff_cards (
  id text primary key,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.staff_cards disable row level security;

-- POS integration settings (Lightspeed, etc.) scoped to company/site/subsite
create table if not exists public.pos_integration_settings (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  provider text not null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.pos_integration_settings disable row level security;

create index if not exists pos_integration_settings_scope_idx
  on public.pos_integration_settings (company_id, site_id, subsite_id, provider);

