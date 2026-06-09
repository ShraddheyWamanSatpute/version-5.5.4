-- Edge Functions server tables (idempotent).

create extension if not exists pgcrypto;

-- Mailbox secrets (encrypted app passwords)
create table if not exists public.mailbox_secret_settings (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  site_id text null,
  subsite_id text null,
  config_type text not null check (config_type in ('bookings','hr','stock')),
  email text not null,
  sender_name text null,
  app_password_enc text not null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create unique index if not exists mailbox_secret_settings_uq
  on public.mailbox_secret_settings (company_id, coalesce(site_id,''), coalesce(subsite_id,''), config_type);

alter table public.mailbox_secret_settings disable row level security;

-- HMRC secrets/tokens (encrypted fields)
create table if not exists public.hmrc_secret_settings (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  site_id text null,
  subsite_id text null,
  level text not null check (level in ('company','site','subsite')),
  client_id text null,
  client_secret_enc text null,
  access_token_enc text null,
  refresh_token_enc text null,
  token_expiry bigint null,
  environment text null check (environment in ('sandbox','production')),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists hmrc_secret_settings_company_idx
  on public.hmrc_secret_settings (company_id);

create unique index if not exists hmrc_secret_settings_uq
  on public.hmrc_secret_settings (company_id, coalesce(site_id,''), coalesce(subsite_id,''), level);

alter table public.hmrc_secret_settings disable row level security;

-- Web push subscriptions (PWA notifications)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shell text not null,
  endpoint text not null,
  p256dh text null,
  auth text null,
  user_agent text null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  last_seen_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create unique index if not exists push_subscriptions_endpoint_uq on public.push_subscriptions (endpoint);
create index if not exists push_subscriptions_shell_idx on public.push_subscriptions (shell);
create index if not exists push_subscriptions_last_seen_idx on public.push_subscriptions (last_seen_at);

alter table public.push_subscriptions disable row level security;

