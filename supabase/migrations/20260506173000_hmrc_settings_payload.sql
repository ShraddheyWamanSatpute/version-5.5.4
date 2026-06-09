-- Non-secret HMRC settings (PAYE ref, etc.) for Cloud Functions parity with legacy RTDB hmrcSettings payloads.

alter table public.hmrc_secret_settings
  add column if not exists settings_payload jsonb not null default '{}'::jsonb;

comment on column public.hmrc_secret_settings.settings_payload is
  'Public-ish HMRC settings (employer refs, sandbox flags, etc.). Encrypted OAuth material stays in *_enc columns.';
