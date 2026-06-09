-- Company invite / join-code tables used by JoinCompany + onboarding flows.
-- IDs are TEXT for compatibility with legacy Firebase IDs.

create table if not exists public.site_invites (
  id text primary key,
  code text unique not null,

  email text,
  company_id text,
  company_name text,
  site_id text,
  site_name text,
  subsite_id text,
  subsite_name text,

  role text,
  department text,

  invited_by text,
  invited_by_name text,
  invited_at bigint,
  expires_at bigint,
  status text,

  accepted_by text,
  accepted_at bigint,

  created_at bigint default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists site_invites_company_id_idx on public.site_invites (company_id);
create index if not exists site_invites_site_id_idx on public.site_invites (site_id);
create index if not exists site_invites_email_idx on public.site_invites (email);

create table if not exists public.employee_join_codes (
  code text primary key,

  company_id text,
  site_id text,
  subsite_id text,
  employee_id text,
  role_id text,

  created_at bigint default (extract(epoch from now()) * 1000)::bigint,
  expires_at bigint,
  revoked boolean default false,

  accepted_by text,
  accepted_at bigint
);

create index if not exists employee_join_codes_company_id_idx on public.employee_join_codes (company_id);
create index if not exists employee_join_codes_employee_id_idx on public.employee_join_codes (employee_id);

