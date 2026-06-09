-- Service charge settings + allocation storage (Supabase replacement for RTDB paths)

create table if not exists public.hr_service_charge_rules (
  id text primary key,
  company_id text not null,
  site_id text not null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists hr_service_charge_rules_company_site_idx
  on public.hr_service_charge_rules (company_id, site_id);

create table if not exists public.hr_service_charge_allocations (
  id text primary key,
  company_id text not null,
  site_id text not null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists hr_service_charge_allocations_company_site_idx
  on public.hr_service_charge_allocations (company_id, site_id);

create table if not exists public.hr_service_charge_employee_allocations (
  id text primary key,
  company_id text not null,
  site_id text not null,
  allocation_id text null,
  employee_id text null,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists hr_service_charge_employee_allocations_company_site_idx
  on public.hr_service_charge_employee_allocations (company_id, site_id);

create index if not exists hr_service_charge_employee_allocations_allocation_id_idx
  on public.hr_service_charge_employee_allocations (allocation_id);

