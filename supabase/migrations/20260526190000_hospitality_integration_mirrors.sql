-- Generic landing layer for hospitality integrations introduced after Square/Lightspeed.
-- Phase 3: external connector workers write here first; section-specific merges/imports can be added safely later.

do $$
declare
  constraint_name text;
begin
  select con.conname
    into constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'integration_product_links'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%provider%'
  limit 1;

  if constraint_name is not null then
    execute format('alter table public.integration_product_links drop constraint %I', constraint_name);
  end if;
end $$;

alter table public.integration_product_links
  add constraint integration_product_links_provider_check
  check (provider in (
    'lightspeed',
    'square',
    'deliverect',
    'fourth',
    'harri',
    'mapal',
    'rekki',
    'vitamojo',
    'marketman'
  ));

create table if not exists public.integration_sync_runs (
  id text primary key,
  provider text not null,
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  status text not null default 'running' check (status in ('running', 'success', 'error', 'cancelled')),
  trigger_source text not null default 'manual',
  started_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  finished_at bigint null,
  counts jsonb not null default '{}'::jsonb,
  error text null,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists integration_sync_runs_scope_idx
  on public.integration_sync_runs (provider, company_id, site_key, subsite_key, started_at desc);

alter table public.integration_sync_runs disable row level security;

create table if not exists public.integration_mirror_records (
  id text primary key,
  provider text not null,
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  section text not null check (section in ('stock', 'pos', 'supply', 'finance', 'hr', 'analytics')),
  entity_type text not null,
  external_id text not null,
  local_id text null,
  payload jsonb not null default '{}'::jsonb,
  source_updated_at bigint null,
  received_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  sync_run_id text null references public.integration_sync_runs(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  unique (provider, company_id, site_key, subsite_key, section, entity_type, external_id)
);

create index if not exists integration_mirror_records_scope_idx
  on public.integration_mirror_records (provider, company_id, site_key, subsite_key, section, entity_type);

create index if not exists integration_mirror_records_local_idx
  on public.integration_mirror_records (provider, company_id, local_id)
  where local_id is not null;

alter table public.integration_mirror_records disable row level security;

comment on table public.integration_sync_runs is
  'One row per external hospitality integration sync/webhook processing run.';

comment on table public.integration_mirror_records is
  'Generic provider-scoped landing table for external hospitality records before they are merged into 1Stop modules.';
