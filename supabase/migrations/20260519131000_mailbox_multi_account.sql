-- Multiple Gmail mailboxes per module (stock | hr | bookings) with a single default per scope.

alter table public.mailbox_secret_settings
  add column if not exists is_default boolean not null default false,
  add column if not exists send_enabled boolean not null default true,
  add column if not exists receive_enabled boolean not null default true;

drop index if exists public.mailbox_secret_settings_uq;

-- One row per email address per company/site/subsite/module.
create unique index if not exists mailbox_secret_settings_email_uq
  on public.mailbox_secret_settings (
    company_id,
    coalesce(site_id, ''),
    coalesce(subsite_id, ''),
    config_type,
    lower(email)
  );

-- At most one default mailbox per scope + module.
create unique index if not exists mailbox_secret_settings_default_uq
  on public.mailbox_secret_settings (company_id, coalesce(site_id, ''), coalesce(subsite_id, ''), config_type)
  where is_default = true;

-- Existing rows (one per scope) become the default sender.
update public.mailbox_secret_settings set is_default = true where is_default = false;
