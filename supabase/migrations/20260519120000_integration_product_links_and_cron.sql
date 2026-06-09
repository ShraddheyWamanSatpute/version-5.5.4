-- Product mapping (external POS id → 1Stop product id) and optional cron hooks for integration schedule ticks.

create table if not exists public.integration_product_links (
  id text primary key,
  provider text not null check (provider in ('lightspeed', 'square')),
  company_id text not null,
  site_key text not null default 'default',
  subsite_key text not null default 'default',
  external_id text not null,
  local_product_id text not null,
  external_sku text null,
  external_name text null,
  payload jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists integration_product_links_scope_idx
  on public.integration_product_links (provider, company_id, site_key, subsite_key);

alter table public.integration_product_links disable row level security;

comment on table public.integration_product_links is
  'Maps external catalog variation/item ids to 1Stop stock product ids per integration scope.';

-- pg_cron (enable in Supabase Dashboard if not already): schedules POST to Edge schedule-tick ops.
-- Replace secrets via Supabase Vault / dashboard; these are placeholders for manual setup.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
  begin
    perform cron.unschedule('lightspeed_k_schedule_tick');
  exception when others then null;
  end;
  begin
    perform cron.unschedule('square_k_schedule_tick');
  exception when others then null;
  end;
  end if;
end $cron$;
