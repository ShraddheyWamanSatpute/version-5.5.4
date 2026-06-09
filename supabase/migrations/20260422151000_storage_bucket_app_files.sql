-- Create the Supabase Storage bucket used by the app.
-- This is safe to run multiple times.

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'app-files') then
    insert into storage.buckets (id, name, public)
    values ('app-files', 'app-files', false);
  end if;
end $$;

