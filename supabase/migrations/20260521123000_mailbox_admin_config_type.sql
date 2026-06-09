alter table public.mailbox_secret_settings
  drop constraint if exists mailbox_secret_settings_config_type_check;

alter table public.mailbox_secret_settings
  add constraint mailbox_secret_settings_config_type_check
  check (config_type in ('bookings', 'hr', 'stock', 'admin'));
