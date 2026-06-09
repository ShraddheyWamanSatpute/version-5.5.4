-- Repair migration for environments where business_settings migration history
-- exists but the table is missing from the live schema/cache.

create table if not exists public.business_settings (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists business_settings_company_idx on public.business_settings(company_id);

do $$
begin
  perform pg_notify('pgrst', 'reload schema');
exception
  when undefined_function then
    null;
end
$$;
