-- Analytics helper functions for the admin "Analytics → Server" tab.
--
-- These are SECURITY DEFINER so they can read from `auth.*`, `pg_*` and other
-- restricted schemas, but execution is REVOKEd from `anon` and `authenticated`
-- so they are only callable by service_role (i.e. the edge function).

-- ── 1. Database size ───────────────────────────────────────────────────────
create or replace function public.admin_db_size()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'bytes', pg_database_size(current_database()),
    'pretty', pg_size_pretty(pg_database_size(current_database()))
  )
$$;

revoke all on function public.admin_db_size() from public, anon, authenticated;
grant execute on function public.admin_db_size() to service_role;

-- ── 2. Top tables by total bytes (includes indexes/toast) ─────────────────
create or replace function public.admin_table_sizes(limit_count int default 25)
returns table (
  schema_name text,
  table_name text,
  total_bytes bigint,
  total_pretty text,
  row_estimate bigint
)
language sql
security definer
set search_path = public
as $$
  select
    n.nspname::text as schema_name,
    c.relname::text as table_name,
    pg_total_relation_size(c.oid)::bigint as total_bytes,
    pg_size_pretty(pg_total_relation_size(c.oid))::text as total_pretty,
    coalesce(c.reltuples, 0)::bigint as row_estimate
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r'
    and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
  order by pg_total_relation_size(c.oid) desc
  limit greatest(coalesce(limit_count, 25), 1);
$$;

revoke all on function public.admin_table_sizes(int) from public, anon, authenticated;
grant execute on function public.admin_table_sizes(int) to service_role;

-- ── 3. Auth users — total + recently active ────────────────────────────────
create or replace function public.admin_auth_user_stats()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'total', (select count(*) from auth.users),
    'confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'last_24h', (select count(*) from auth.users where last_sign_in_at >= now() - interval '24 hours'),
    'last_7d',  (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'last_30d', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
    'created_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'created_30d',(select count(*) from auth.users where created_at >= now() - interval '30 days')
  )
$$;

revoke all on function public.admin_auth_user_stats() from public, anon, authenticated;
grant execute on function public.admin_auth_user_stats() to service_role;

-- ── 4. Admin KV breakdown by top-level path prefix ─────────────────────────
create or replace function public.admin_kv_breakdown()
returns table (
  prefix text,
  rows bigint,
  total_bytes bigint
)
language sql
security definer
set search_path = public
as $$
  select
    coalesce(split_part(path, '/', 2), '(root)') as prefix,
    count(*)::bigint as rows,
    coalesce(sum(octet_length(coalesce(value::text, ''))), 0)::bigint as total_bytes
  from public.admin_kv
  group by 1
  order by total_bytes desc;
$$;

revoke all on function public.admin_kv_breakdown() from public, anon, authenticated;
grant execute on function public.admin_kv_breakdown() to service_role;

-- ── 5. Storage buckets summary ─────────────────────────────────────────────
create or replace function public.admin_storage_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  begin
    select jsonb_build_object(
      'buckets', coalesce(
        (
          select jsonb_agg(jsonb_build_object(
            'name', b.id,
            'objects', coalesce(o.cnt, 0),
            'total_bytes', coalesce(o.total_bytes, 0)
          ) order by coalesce(o.total_bytes, 0) desc)
          from storage.buckets b
          left join (
            select bucket_id, count(*) as cnt, sum(coalesce((metadata->>'size')::bigint, 0)) as total_bytes
            from storage.objects
            group by bucket_id
          ) o on o.bucket_id = b.id
        ),
        '[]'::jsonb
      ),
      'total_objects', coalesce((select count(*) from storage.objects), 0),
      'total_bytes',   coalesce((select sum(coalesce((metadata->>'size')::bigint, 0)) from storage.objects), 0)
    )
    into result;
  exception when others then
    result := jsonb_build_object('buckets', '[]'::jsonb, 'total_objects', 0, 'total_bytes', 0, 'error', sqlerrm);
  end;
  return result;
end;
$$;

revoke all on function public.admin_storage_stats() from public, anon, authenticated;
grant execute on function public.admin_storage_stats() to service_role;
