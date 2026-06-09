alter table public.push_subscriptions
  add column if not exists user_id text null,
  add column if not exists company_id text null,
  add column if not exists site_id text null,
  add column if not exists subsite_id text null;

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

create index if not exists push_subscriptions_company_idx
  on public.push_subscriptions (company_id);

create index if not exists push_subscriptions_scope_idx
  on public.push_subscriptions (company_id, site_id, subsite_id);
