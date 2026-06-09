-- Checklist completions (CompanyContext Checklist History)

create table if not exists public.checklist_completions (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  checklist_id text null,
  completion_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists checklist_completions_company_idx on public.checklist_completions(company_id);
create index if not exists checklist_completions_site_idx on public.checklist_completions(company_id, site_id);
create index if not exists checklist_completions_subsite_idx on public.checklist_completions(company_id, site_id, subsite_id);

alter table public.checklist_completions enable row level security;

