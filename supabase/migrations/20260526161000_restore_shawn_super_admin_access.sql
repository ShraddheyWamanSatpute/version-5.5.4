-- Restore platform admin access for Shawn's Firebase Auth account.
-- /App company selection uses integration_staff_users as the trusted
-- Supabase-side global admin gate for listing all companies.
insert into public.integration_staff_users (user_uid, is_super_admin, staff_active, staff_payload)
values (
  '6vpy1IeLagTXg59NCCWPz0yKJnB3',
  true,
  true,
  '{"adminStaff":{"active":true,"pages":["companies","integrations","ops"]}}'::jsonb
)
on conflict (user_uid) do update set
  is_super_admin = true,
  staff_active = true,
  staff_payload = public.integration_staff_users.staff_payload || excluded.staff_payload,
  updated_at = now();
