create table if not exists public.admin_kv (
  path text primary key,
  value jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.admin_kv disable row level security;

create index if not exists admin_kv_path_prefix_idx on public.admin_kv (path);

