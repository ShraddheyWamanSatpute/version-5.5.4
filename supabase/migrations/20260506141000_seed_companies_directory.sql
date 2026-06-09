-- Optional display names for admin directory: one row per known company_id (id as display_name until you edit).
insert into public.companies_directory (id, display_name, payload)
select distinct x.company_id,
  x.company_id,
  '{}'::jsonb
from (
  select company_id from public.company_sites
  union all
  select company_id from public.company_user_memberships
  union all
  select company_id from public.company_subsites
) x
where x.company_id is not null
  and trim(x.company_id) <> ''
on conflict (id) do nothing;
