-- Generic OAuth token storage (replaces Firestore `oauth_tokens`).
-- Used by Edge Functions (oauth-status, oauth-google/outlook, admin email/calendar, etc).

create table if not exists public.oauth_tokens (
  id text primary key,
  provider text not null default '',
  email text null,
  company_id text null,
  site_id text null,
  subsite_id text null,
  user_id text null,
  access_token text null,
  refresh_token text null,
  token_type text null,
  scope text null,
  expires_at bigint null,
  connected_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  last_used_at bigint null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists oauth_tokens_provider_idx on public.oauth_tokens (provider);
create index if not exists oauth_tokens_company_idx on public.oauth_tokens (company_id);
create index if not exists oauth_tokens_user_idx on public.oauth_tokens (user_id);

alter table public.oauth_tokens disable row level security;

