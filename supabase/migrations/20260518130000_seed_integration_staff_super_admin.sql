-- Grant Lightspeed admin integrations access (Firebase Auth uid).
insert into public.integration_staff_users (user_uid, is_super_admin, staff_active, staff_payload)
values ('6vpy1IeLagTXg59NCCWPz0yKJnB3', true, true, '{}'::jsonb)
on conflict (user_uid) do update set
  is_super_admin = excluded.is_super_admin,
  staff_active = excluded.staff_active,
  updated_at = now();
