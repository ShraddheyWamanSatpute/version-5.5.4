-- HR contracts (replaces RTDB HR contracts under /data/hr/contracts or /contracts)

create table if not exists public.hr_contracts (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists hr_contracts_company_site_idx
  on public.hr_contracts (company_id, site_id);

