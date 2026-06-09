-- Fix legacy Firebase ID collisions:
-- Site/Subsite IDs are not globally unique across companies in RTDB exports.
-- Use composite primary keys scoped by company.

do $$
begin
  -- company_sites: (company_id, id)
  if exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'company_sites'
      and c.conname = 'company_sites_pkey'
  ) then
    alter table public.company_sites drop constraint company_sites_pkey;
  end if;

  begin
    alter table public.company_sites add primary key (company_id, id);
  exception when duplicate_object then
    -- already has desired PK
  end;

  -- company_subsites: (company_id, site_id, id)
  if exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'company_subsites'
      and c.conname = 'company_subsites_pkey'
  ) then
    alter table public.company_subsites drop constraint company_subsites_pkey;
  end if;

  begin
    alter table public.company_subsites add primary key (company_id, site_id, id);
  exception when duplicate_object then
    -- already has desired PK
  end;
end $$;

