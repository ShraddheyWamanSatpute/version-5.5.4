-- Align HR tables with ops-router PAYLOAD_JSON_TABLES (base_path + jsonb payload).
-- Idempotent: safe to run on DBs that already have these columns.

create table if not exists public.time_off_requests (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.time_off_requests add column if not exists base_path text;
alter table public.time_off_requests add column if not exists subsite_id text;
alter table public.time_off_requests add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists time_off_requests_base_path_idx on public.time_off_requests (base_path);

-- Legacy flat HR tables used timestamp columns; ops-router writes bigint ms.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'time_off_requests'
      and column_name = 'created_at'
      and data_type in ('timestamp without time zone', 'timestamp with time zone')
  ) then
    alter table public.time_off_requests
      alter column created_at type bigint using (extract(epoch from created_at) * 1000)::bigint;
    alter table public.time_off_requests
      alter column updated_at type bigint using (extract(epoch from updated_at) * 1000)::bigint;
  end if;
end $$;

create table if not exists public.employees (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.employees add column if not exists base_path text;
alter table public.employees add column if not exists subsite_id text;
alter table public.employees add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists employees_base_path_idx on public.employees (base_path);

create table if not exists public.departments (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.departments add column if not exists base_path text;
alter table public.departments add column if not exists subsite_id text;
alter table public.departments add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists departments_base_path_idx on public.departments (base_path);

create table if not exists public.roles (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.roles add column if not exists base_path text;
alter table public.roles add column if not exists subsite_id text;
alter table public.roles add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists roles_base_path_idx on public.roles (base_path);

create table if not exists public.schedules (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.schedules add column if not exists base_path text;
alter table public.schedules add column if not exists subsite_id text;
alter table public.schedules add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists schedules_base_path_idx on public.schedules (base_path);

do $$
declare
  tbl text;
begin
  foreach tbl in array array['schedules', 'employees', 'departments', 'roles', 'attendances', 'notifications']
  loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = tbl
        and column_name = 'created_at'
        and data_type in ('timestamp without time zone', 'timestamp with time zone')
    ) then
      execute format(
        'alter table public.%I alter column created_at type bigint using (extract(epoch from created_at) * 1000)::bigint',
        tbl
      );
      execute format(
        'alter table public.%I alter column updated_at type bigint using (extract(epoch from updated_at) * 1000)::bigint',
        tbl
      );
    end if;
  end loop;
end $$;

create table if not exists public.attendances (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.attendances add column if not exists base_path text;
alter table public.attendances add column if not exists subsite_id text;
alter table public.attendances add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists attendances_base_path_idx on public.attendances (base_path);

create table if not exists public.notifications (
  id text primary key,
  company_id text,
  site_id text,
  subsite_id text,
  base_path text,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.notifications add column if not exists base_path text;
alter table public.notifications add column if not exists subsite_id text;
alter table public.notifications add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists notifications_base_path_idx on public.notifications (base_path);
