-- Company sites + subsites
-- These are required for CompanyContext's company → site → subsite selectors.

create table if not exists public.company_sites (
  id text primary key,
  company_id text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists company_sites_company_idx on public.company_sites(company_id);

create table if not exists public.company_subsites (
  id text primary key,
  company_id text not null,
  site_id text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists company_subsites_company_site_idx on public.company_subsites(company_id, site_id);

alter table public.company_sites enable row level security;
alter table public.company_subsites enable row level security;

