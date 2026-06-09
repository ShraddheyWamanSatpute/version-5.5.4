-- Finance budgets: entity fields (actual, budgeted, remaining, etc.) live in payload jsonb only.
-- Idempotent — matches linked Supabase schema used by ops-router.

create table if not exists public.finance_budgets (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  base_path text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists finance_budgets_base_path_idx on public.finance_budgets (base_path);
create index if not exists finance_budgets_company_site_idx on public.finance_budgets (company_id, site_id);

alter table public.finance_budgets disable row level security;
