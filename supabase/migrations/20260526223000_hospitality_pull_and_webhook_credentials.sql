alter table public.hospitality_integration_secrets
  add column if not exists base_url text null,
  add column if not exists webhook_secret_enc text null,
  add column if not exists last_validated_at bigint null;

comment on column public.hospitality_integration_secrets.base_url is
  'Provider API base URL for credential-backed pull operations.';

comment on column public.hospitality_integration_secrets.webhook_secret_enc is
  'Encrypted per-scope webhook signing/shared secret.';
