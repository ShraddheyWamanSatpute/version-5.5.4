-- Company/user membership mapping (replaces RTDB users/{uid}/companies/{companyId}
-- and companies/{companyId}/users/{uid}).

create table if not exists public.company_user_memberships (
  company_id text not null,
  user_id text not null,
  role text null,
  department text null,
  access_level text null,
  site_id text null,
  subsite_id text null,
  assigned_sites jsonb not null default '[]'::jsonb,
  assigned_subsites jsonb not null default '[]'::jsonb,
  joined_at bigint null,
  is_default boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, user_id)
);

create index if not exists company_user_memberships_user_idx
  on public.company_user_memberships (user_id);

