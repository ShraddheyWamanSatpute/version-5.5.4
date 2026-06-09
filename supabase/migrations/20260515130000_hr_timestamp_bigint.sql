-- Convert legacy HR timestamp columns to bigint ms (matches ops-router writes).
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'schedules', 'employees', 'departments', 'roles',
    'attendances', 'notifications', 'time_off_requests'
  ]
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
