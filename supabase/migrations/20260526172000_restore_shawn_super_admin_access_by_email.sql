-- Keep Shawn's 1Stop global admin access resilient if Firebase UID based
-- migration rows were missed but the Supabase user profile is present.
insert into public.integration_staff_users (user_uid, is_super_admin, staff_active, staff_payload)
select
  user_id,
  true,
  true,
  '{"adminStaff":{"active":true,"pages":["companies","integrations","ops"]}}'::jsonb
from public.user_profiles
where lower(coalesce(payload->>'email', payload->>'userEmail', payload->>'emailAddress', '')) = 'shawnpotera00@gmail.com'
   or user_id = '6vpy1IeLagTXg59NCCWPz0yKJnB3'
on conflict (user_uid) do update set
  is_super_admin = true,
  staff_active = true,
  staff_payload = public.integration_staff_users.staff_payload || excluded.staff_payload,
  updated_at = now();

