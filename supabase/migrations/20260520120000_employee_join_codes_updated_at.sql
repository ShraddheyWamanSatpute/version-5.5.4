-- Align employee_join_codes with site_invites (ops-router sets updated_at on write).

alter table public.employee_join_codes
  add column if not exists updated_at bigint default (extract(epoch from now()) * 1000)::bigint;

update public.employee_join_codes
set updated_at = coalesce(created_at, (extract(epoch from now()) * 1000)::bigint)
where updated_at is null;
