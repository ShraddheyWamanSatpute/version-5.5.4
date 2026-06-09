-- Company/Settings helper tables for CompanyContext parity

create table if not exists public.company_data_configuration (
  company_id text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.company_site_data_configuration (
  company_id text not null,
  site_id text not null,
  config jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_id)
);

create table if not exists public.company_section_settings (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  section text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists company_section_settings_company_idx on public.company_section_settings(company_id);
create index if not exists company_section_settings_section_idx on public.company_section_settings(section);

create table if not exists public.company_reports (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  report_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists company_reports_company_idx on public.company_reports(company_id);
create index if not exists company_reports_type_idx on public.company_reports(report_type);

