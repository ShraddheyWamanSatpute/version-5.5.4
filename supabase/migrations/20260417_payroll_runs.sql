create table if not exists public.payroll_runs (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  base_path text not null,
  name text null,
  status text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists payroll_runs_base_path_idx on public.payroll_runs (base_path);
create index if not exists payroll_runs_company_idx on public.payroll_runs (company_id);
