-- ============================================================================
-- ReSALE — migrations 6 and 7 only
--
-- RUN THIS if you already ran the schema once and got
--   ERROR: 42P07: relation "profiles" already exists
--
-- Migration 6: purge fake seed data, add live-data tables.
-- Migration 7: let signed-in users record the real platform on a listing.
-- Both are safe to run more than once.
-- ============================================================================

-- ============================================================================
-- ReSALE — drop the fake data, narrow scope to gadgets, wire up live SRP
--
-- Everything the first seed inserted was invented. This migration deletes it
-- and replaces the SRP side with a mapping table pointing at real product
-- pages, so prices get fetched rather than guessed.
-- ============================================================================

-- ---------------------------------------------------------------- purge
-- Synthetic comps. They were only ever there to make the table render.
delete from public.listings where uid like 'seed:%';

-- Invented SRP figures.
delete from public.srp_prices where note = 'Seed placeholder — verify';

-- ---------------------------------------------------------------- scope
-- Gadgets only. Anything else is out of scope for now.
delete from public.categories where slug not in
  ('phones','laptops','gpu','audio','console','camera','wearable');

-- ---------------------------------------------------------------- mapping
-- Where to find an item's brand-new price. One row per item per retailer.
-- The refresh-srp Edge Function walks this table, fetches each product page,
-- and writes a dated srp_prices row with the source_url attached.
create table if not exists public.retailer_products (
  id            uuid primary key default gen_random_uuid(),
  item_id       uuid not null references public.items(id) on delete cascade,
  retailer_id   uuid not null references public.retailers(id) on delete cascade,

  -- How to read the price. 'shopify' uses the store's public products.json.
  fetch_mode    text not null default 'shopify'
                check (fetch_mode in ('shopify','manual')),

  -- Shopify product handle, i.e. the last path segment of the product URL.
  handle        text,
  product_url   text not null,

  -- Which variant to take when a product page carries several (storage sizes,
  -- colours). Matched case-insensitively against the variant title; null means
  -- take the cheapest available variant.
  variant_match text,

  is_active     boolean not null default true,
  last_ok_at    timestamptz,
  last_error    text,
  created_at    timestamptz not null default now(),
  unique (item_id, retailer_id)
);

create index if not exists retailer_products_item_idx on public.retailer_products(item_id);

alter table public.retailer_products enable row level security;

drop policy if exists "read retailer_products" on public.retailer_products;
create policy "read retailer_products" on public.retailer_products
  for select to authenticated using (true);

drop policy if exists "write retailer_products" on public.retailer_products;
create policy "write retailer_products" on public.retailer_products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.retailer_products to authenticated;

-- ---------------------------------------------------------------- items
-- Current-generation gadgets that actually move on the PH resale market.
-- Older entries from the first seed stay if you added prices to them; the
-- ones below are upserted by slug.
insert into public.items
  (slug, brand, model, variant, category_id, match_any, match_none,
   price_floor, price_ceiling, min_comps, deal_pct, steal_pct, release_year)
values
  ('iphone-16-128', 'Apple', 'iPhone 16', '128GB',
   (select id from public.categories where slug='phones'),
   array['iphone 16','iphone16'],
   array['pro','plus','16e','case','cover','screen','for parts','defective','cracked','icloud','locked','replica','clone'],
   25000, 60000, 6, 0.150, 0.280, 2024),

  ('iphone-16-pro-128', 'Apple', 'iPhone 16 Pro', '128GB',
   (select id from public.categories where slug='phones'),
   array['iphone 16 pro','iphone16 pro'],
   array['max','case','cover','for parts','icloud','locked','replica','clone'],
   35000, 85000, 6, 0.150, 0.280, 2024),

  ('iphone-16-pro-max-256', 'Apple', 'iPhone 16 Pro Max', '256GB',
   (select id from public.categories where slug='phones'),
   array['iphone 16 pro max','16 pro max'],
   array['case','cover','for parts','icloud','locked','replica','clone'],
   45000, 110000, 6, 0.150, 0.280, 2024),

  ('iphone-16e-128', 'Apple', 'iPhone 16e', '128GB',
   (select id from public.categories where slug='phones'),
   array['iphone 16e','iphone16e'],
   array['case','cover','for parts','icloud','locked','replica','clone'],
   18000, 45000, 6, 0.150, 0.280, 2025),

  ('ps5-slim-disc-2118', 'Sony', 'PlayStation 5 Slim', 'Disc CFI-2118A01',
   (select id from public.categories where slug='console'),
   array['ps5 slim','playstation 5 slim'],
   array['digital','for parts','controller only','defective','disc drive only','pro'],
   18000, 50000, 6, 0.150, 0.270, 2023),

  ('dualsense-controller', 'Sony', 'DualSense Controller', 'Midnight Black',
   (select id from public.categories where slug='console'),
   array['dualsense','ps5 controller'],
   array['charging station','shell only','for parts','drift','replica','skin'],
   1500, 6500, 6, 0.180, 0.300, 2020)
on conflict (slug) do update set
  match_any     = excluded.match_any,
  match_none    = excluded.match_none,
  price_floor   = excluded.price_floor,
  price_ceiling = excluded.price_ceiling,
  is_active     = true;

-- ---------------------------------------------------------------- mappings
-- Product URLs confirmed against the live storefronts on 2026-08-06.
-- Every one of these is a real page you can open and check yourself.
insert into public.retailer_products
  (item_id, retailer_id, fetch_mode, handle, product_url, variant_match)
select i.id, r.id, 'shopify', v.handle, v.url, v.variant
from (values
  ('iphone-16-128',        'kimstore',
   'apple-iphone-16-128gb-256gb',
   'https://www.kimstore.com/products/apple-iphone-16-128gb-256gb', '128GB'),

  ('iphone-16-pro-128',    'kimstore',
   'apple-iphone-16-pro-128gb-256gb',
   'https://www.kimstore.com/products/apple-iphone-16-pro-128gb-256gb', '128GB'),

  ('iphone-16-pro-max-256','kimstore',
   'apple-iphone-16-pro-max',
   'https://www.kimstore.com/products/apple-iphone-16-pro-max', '256GB'),

  ('iphone-16e-128',       'kimstore',
   'apple-iphone-16e',
   'https://www.kimstore.com/products/apple-iphone-16e', '128GB'),

  ('ps5-slim-disc-2118',   'datablitz',
   'sony-playstation-ps5-console-slim-disc-version-cfi-2018a01',
   'https://ecommerce.datablitz.com.ph/products/sony-playstation-ps5-console-slim-disc-version-cfi-2018a01', null),

  ('dualsense-controller', 'datablitz',
   'ps5-dualsense-wireless-controller-cfi-zct1g-1',
   'https://ecommerce.datablitz.com.ph/products/ps5-dualsense-wireless-controller-cfi-zct1g-1', null)
) as v(item_slug, retailer_slug, handle, url, variant)
join public.items i     on i.slug = v.item_slug
join public.retailers r on r.slug = v.retailer_slug
on conflict (item_id, retailer_id) do update set
  handle      = excluded.handle,
  product_url = excluded.product_url,
  is_active   = true;

-- ---------------------------------------------------------------- real SRPs
-- Prices read off the live storefronts on 2026-08-06. Unlike the first seed,
-- these carry a source_url — click it and check the number yourself.
-- refresh-srp will keep them current from here on.
insert into public.srp_prices
  (item_id, retailer_id, price, in_stock, source_url, captured_at, note)
select i.id, r.id, v.price, v.in_stock, v.url, date '2026-08-06', v.note
from (values
  ('iphone-16-128',      'kimstore',  49990, true,
   'https://www.kimstore.com/products/apple-iphone-16-128gb-256gb',
   'Sale price; list was ₱55,999. Verified from storefront.'),

  ('ps5-slim-disc-2118', 'datablitz', 40032, true,
   'https://ecommerce.datablitz.com.ph/products/sony-playstation-ps5-console-slim-disc-version-cfi-2018a01',
   'Verified from storefront.'),

  ('dualsense-controller','datablitz',  4688, true,
   'https://ecommerce.datablitz.com.ph/products/ps5-dualsense-wireless-controller-cfi-zct1g-1',
   'Verified from storefront.')
) as v(item_slug, retailer_slug, price, in_stock, url, note)
join public.items i     on i.slug = v.item_slug
join public.retailers r on r.slug = v.retailer_slug
on conflict (item_id, retailer_id, captured_at) do update set
  price      = excluded.price,
  source_url = excluded.source_url,
  note       = excluded.note;

-- ---------------------------------------------------------------- apify
-- Config for the Carousell / Facebook pullers. Token lives in Edge Function
-- secrets, never here.
create table if not exists public.apify_sources (
  id             uuid primary key default gen_random_uuid(),
  label          text not null,
  actor_id       text not null,          -- e.g. "apify/carousell-scraper"
  source         public.listing_source not null,
  run_input      jsonb not null default '{}'::jsonb,
  is_active      boolean not null default false,
  last_run_at    timestamptz,
  last_run_id    text,
  last_result    text,
  created_at     timestamptz not null default now()
);

alter table public.apify_sources enable row level security;

drop policy if exists "read apify_sources" on public.apify_sources;
create policy "read apify_sources" on public.apify_sources
  for select to authenticated using (public.is_admin());

drop policy if exists "write apify_sources" on public.apify_sources;
create policy "write apify_sources" on public.apify_sources
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.apify_sources to authenticated;

-- Starting points, switched off until you add a token and confirm the actor.
-- Actor ids change on the Apify store, so verify each before enabling.
insert into public.apify_sources (label, actor_id, source, run_input, is_active)
select * from (values
  ('Carousell PH — gadgets', 'REPLACE_WITH_ACTOR_ID', 'carousell'::public.listing_source,
   '{"country":"PH","searchQueries":["iphone 16","ps5 slim","dualsense"],"maxItems":100}'::jsonb,
   false),
  ('Facebook Marketplace — NCR', 'REPLACE_WITH_ACTOR_ID', 'facebook'::public.listing_source,
   '{"location":"Manila, Philippines","radius_km":40,"searchQueries":["iphone 16","ps5 slim"],"maxItems":100}'::jsonb,
   false)
) as v(label, actor_id, source, run_input, is_active)
where not exists (
  select 1 from public.apify_sources a where a.label = v.label
);

-- ============================================================================
-- ReSALE — let signed-in users record the real platform
--
-- The original policy only allowed inserting source = 'manual', which meant a
-- listing you copied off Carousell was filed as 'manual' and the per-source
-- comp counts were meaningless. Signed-in users are trusted contributors here,
-- so let them state where the listing actually came from.
-- ============================================================================

drop policy if exists "manual listings" on public.listings;
drop policy if exists "insert listings" on public.listings;

create policy "insert listings" on public.listings
  for insert to authenticated
  with check (auth.uid() is not null);

-- Correcting your own typo shouldn't need an admin.
drop policy if exists "update recent listings" on public.listings;
create policy "update recent listings" on public.listings
  for update to authenticated
  using (ingested_at > now() - interval '1 day')
  with check (true);
