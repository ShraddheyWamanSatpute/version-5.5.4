-- Supplier portal product favorites (replaces RTDB supplierPortal/favorites/*)

create table if not exists public.stock_favorite_products (
  company_id text not null,
  site_id text not null,
  product_id text not null,
  added_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (company_id, site_id, product_id)
);

create index if not exists stock_favorite_products_company_site_idx
  on public.stock_favorite_products (company_id, site_id);

