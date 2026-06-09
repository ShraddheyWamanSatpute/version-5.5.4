create table if not exists public.rota_solver_settings (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  base_path text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists rota_solver_settings_company_idx on public.rota_solver_settings (company_id);
create index if not exists rota_solver_settings_base_path_idx on public.rota_solver_settings (base_path);

create table if not exists public.covers_baseline (
  id text primary key,
  company_id text null,
  site_id text null,
  subsite_id text null,
  day_of_week integer not null,
  avg_covers numeric not null default 0,
  source text null,
  notes text null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists covers_baseline_company_idx on public.covers_baseline (company_id);
create index if not exists covers_baseline_scope_idx on public.covers_baseline (company_id, site_id, subsite_id, day_of_week);

create table if not exists public.weather_forecast (
  id text primary key,
  company_id text null,
  site_id text null,
  subsite_id text null,
  forecast_date date not null,
  condition text null,
  temp_c numeric null,
  precip_mm numeric null,
  wind_kph numeric null,
  source text null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists weather_forecast_company_idx on public.weather_forecast (company_id);
create index if not exists weather_forecast_scope_date_idx on public.weather_forecast (company_id, site_id, subsite_id, forecast_date);
