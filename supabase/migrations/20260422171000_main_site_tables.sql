-- Main-site public marketing content (replaces main-site Firebase Firestore usage)

create table if not exists public.site_settings (
  id text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.site_settings disable row level security;

create table if not exists public.site_leads (
  id text primary key,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.site_leads disable row level security;
create index if not exists site_leads_created_idx on public.site_leads (created_at desc);

create table if not exists public.site_profiles (
  id text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.site_profiles disable row level security;

