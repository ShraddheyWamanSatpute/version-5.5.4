-- Enable Supabase realtime on admin_kv so multi-client subscribers
-- (subscribeUnderPrefix / adminSubscribe) receive postgres_changes events.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'admin_kv'
    ) then
      execute 'alter publication supabase_realtime add table public.admin_kv';
    end if;
  end if;
end$$;
