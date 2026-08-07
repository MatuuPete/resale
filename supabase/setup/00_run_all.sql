-- ============================================================================
-- ReSALE — complete database setup
--
-- FRESH PROJECTS ONLY. If you get
--   ERROR: 42P07: relation "profiles" already exists
-- the schema is already in place - run 06_gadgets_live_only.sql instead.
-- ============================================================================


-- FILE: 20260806000100_init.sql

-- ============================================================================
-- ReSALE — core schema
-- Truth table: brand-new SRP (per PH retailer) vs live resale listings.
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  display_name text,
  role        text not null default 'member' check (role in ('member','admin')),
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- ---------------------------------------------------------------- taxonomy
create table public.categories (
  id    uuid primary key default gen_random_uuid(),
  slug  text not null unique,
  name  text not null,
  icon  text
);

-- PH brand-new retailers whose SRP we track.
create table public.retailers (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  kind       text not null default 'official'
             check (kind in ('official','authorized','marketplace','grey')),
  website    text,
  -- trust weight when blending several SRPs into one reference price
  weight     numeric(3,2) not null default 1.00 check (weight between 0 and 1),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- items
-- One canonical product ("iPhone 13 128GB"). Everything hangs off this.
create table public.items (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  brand         text not null,
  model         text not null,
  variant       text,                       -- "128GB", "12GB", "2nd gen"
  category_id   uuid references public.categories(id) on delete set null,
  image_url     text,
  release_year  int,

  -- matching rules, ported from the bot's watchlist
  match_any     text[] not null default '{}',
  match_none    text[] not null default '{}',

  -- sanity band: comps outside this are junk/parts/a different item
  price_floor   int,
  price_ceiling int,

  -- scoring knobs
  min_comps     int  not null default 6,
  deal_pct      numeric(4,3) not null default 0.180,
  steal_pct     numeric(4,3) not null default 0.300,

  is_active     boolean not null default true,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index items_brand_model_idx on public.items using gin ((brand || ' ' || model) gin_trgm_ops);
create index items_category_idx on public.items(category_id);

-- ---------------------------------------------------------------- SRP
-- Brand-new price for an item at one retailer, at a point in time.
create table public.srp_prices (
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references public.items(id) on delete cascade,
  retailer_id  uuid not null references public.retailers(id) on delete cascade,
  price        int not null check (price > 0),      -- whole pesos
  currency     text not null default 'PHP',
  in_stock     boolean not null default true,
  source_url   text,
  captured_at  date not null default current_date,
  note         text,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (item_id, retailer_id, captured_at)
);

create index srp_item_idx on public.srp_prices(item_id, captured_at desc);

-- ---------------------------------------------------------------- listings
create type public.listing_source as enum ('facebook','carousell','shopee','lazada','manual','other');
create type public.listing_condition as enum ('brand_new','open_box','like_new','used','for_parts','unknown');
create type public.deal_tier as enum ('STEAL','DEAL','FAIR','REVIEW','THIN','SUSPICIOUS','SKIP');

create table public.listings (
  id           uuid primary key default gen_random_uuid(),
  uid          text not null unique,     -- stable hash: source + native id/url
  source       public.listing_source not null,
  native_id    text,
  item_id      uuid references public.items(id) on delete set null,
  title        text not null,
  url          text not null,
  price        int,                      -- null = "PM for price"
  condition    public.listing_condition not null default 'unknown',
  location     text,
  seller_name  text,
  image_url    text,
  posted_at    timestamptz,
  is_sold      boolean not null default false,
  raw          jsonb not null default '{}'::jsonb,
  ingested_at  timestamptz not null default now()
);

create index listings_item_idx    on public.listings(item_id, posted_at desc);
create index listings_source_idx  on public.listings(source, ingested_at desc);
create index listings_price_idx   on public.listings(item_id, price) where price is not null;

-- ---------------------------------------------------------------- candidates
-- A listing you are actually considering buying. Your shortlist.
create table public.candidates (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  listing_id    uuid references public.listings(id) on delete set null,
  item_id       uuid not null references public.items(id) on delete cascade,

  -- what you'd actually pay / expect, filled by you
  ask_price     int not null check (ask_price >= 0),
  target_buy    int,
  expected_sell int,
  fees_pct      numeric(4,3) not null default 0.000,   -- platform + payment fees
  logistics_cost int not null default 0,               -- shipping, meetup, cleaning

  condition     public.listing_condition not null default 'used',
  status        text not null default 'watching'
                check (status in ('watching','contacted','negotiating','bought','passed','sold')),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index candidates_user_idx on public.candidates(user_id, created_at desc);

-- ---------------------------------------------------------------- ingest keys
create table public.ingest_keys (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  key_hash    text not null unique,       -- sha256 of the raw key
  is_active   boolean not null default true,
  created_by  uuid references auth.users(id) on delete set null,
  last_used_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

create trigger items_touch      before update on public.items      for each row execute function public.touch_updated_at();
create trigger candidates_touch before update on public.candidates for each row execute function public.touch_updated_at();


-- FILE: 20260806000200_views.sql

-- ============================================================================
-- ReSALE — the truth table
-- Brand-new SRP on one side, live resale market on the other, delta between.
-- ============================================================================

-- Latest SRP per (item, retailer). SRP rows are append-only history, so
-- "current" means the most recent capture, not the only row.
create or replace view public.v_latest_srp as
select distinct on (s.item_id, s.retailer_id)
  s.item_id,
  s.retailer_id,
  r.slug  as retailer_slug,
  r.name  as retailer_name,
  r.kind  as retailer_kind,
  r.weight as retailer_weight,
  s.price,
  s.in_stock,
  s.source_url,
  s.captured_at
from public.srp_prices s
join public.retailers r on r.id = s.retailer_id
order by s.item_id, s.retailer_id, s.captured_at desc;

-- One reference brand-new price per item.
-- Official/authorised stores are the anchor; a weighted mean keeps a single
-- rogue marketplace listing from dragging the reference price around.
create or replace view public.v_item_srp as
select
  item_id,
  min(price) filter (where in_stock)                        as srp_low,
  max(price)                                                as srp_high,
  round(sum(price * retailer_weight) / nullif(sum(retailer_weight), 0))::int as srp_reference,
  count(*)::int                                             as srp_sources,
  max(captured_at)                                          as srp_updated
from public.v_latest_srp
group by item_id;

-- Resale market, from listings seen in the last 45 days that carry a price
-- and sit inside the item's sanity band.
create or replace view public.v_item_resale as
with banded as (
  select
    l.item_id,
    l.price,
    l.source,
    l.condition
  from public.listings l
  join public.items i on i.id = l.item_id
  where l.price is not null
    and l.price > 0
    and not l.is_sold
    and coalesce(l.posted_at, l.ingested_at) > now() - interval '45 days'
    and (i.price_floor   is null or l.price >= i.price_floor)
    and (i.price_ceiling is null or l.price <= i.price_ceiling)
)
select
  item_id,
  count(*)::int                                                              as comp_count,
  min(price)                                                                 as resale_min,
  max(price)                                                                 as resale_max,
  percentile_cont(0.25) within group (order by price)::int                   as resale_p25,
  percentile_cont(0.50) within group (order by price)::int                   as resale_median,
  percentile_cont(0.75) within group (order by price)::int                   as resale_p75,
  count(*) filter (where source = 'facebook')::int                           as comps_facebook,
  count(*) filter (where source = 'carousell')::int                          as comps_carousell
from banded
group by item_id;

-- ---------------------------------------------------------------- THE TABLE
create or replace view public.v_truth_table as
select
  i.id                as item_id,
  i.slug,
  i.brand,
  i.model,
  i.variant,
  i.image_url,
  i.category_id,
  c.name              as category_name,
  i.min_comps,
  i.deal_pct,
  i.steal_pct,
  i.price_floor,
  i.price_ceiling,

  srp.srp_reference,
  srp.srp_low,
  srp.srp_high,
  srp.srp_sources,
  srp.srp_updated,

  rs.resale_median,
  rs.resale_p25,
  rs.resale_p75,
  rs.resale_min,
  rs.resale_max,
  coalesce(rs.comp_count, 0) as comp_count,
  coalesce(rs.comps_facebook, 0) as comps_facebook,
  coalesce(rs.comps_carousell, 0) as comps_carousell,

  -- how much the used market discounts this item off brand new
  (srp.srp_reference - rs.resale_median)                                as depreciation_php,
  case when srp.srp_reference > 0
       then round((srp.srp_reference - rs.resale_median)::numeric
                  / srp.srp_reference, 4)
  end                                                                   as depreciation_pct,

  -- the spread you can actually work in: buy at p25, sell at median
  (rs.resale_median - rs.resale_p25)                                    as spread_php,
  case when rs.resale_p25 > 0
       then round((rs.resale_median - rs.resale_p25)::numeric / rs.resale_p25, 4)
  end                                                                   as spread_pct,

  -- confidence: enough comps AND at least one brand-new anchor
  case
    when srp.srp_reference is null then 'no_srp'
    when coalesce(rs.comp_count, 0) < i.min_comps then 'thin'
    when coalesce(rs.comp_count, 0) < i.min_comps * 3 then 'ok'
    else 'strong'
  end                                                                   as confidence
from public.items i
left join public.categories c    on c.id = i.category_id
left join public.v_item_srp srp  on srp.item_id = i.id
left join public.v_item_resale rs on rs.item_id = i.id
where i.is_active;

-- Every live listing scored against its item's market + SRP.
create or replace view public.v_scored_listings as
select
  l.id,
  l.uid,
  l.source,
  l.title,
  l.url,
  l.price,
  l.condition,
  l.location,
  l.image_url,
  l.posted_at,
  l.ingested_at,
  l.is_sold,
  t.item_id,
  t.brand, t.model, t.variant, t.slug,
  t.srp_reference,
  t.resale_median,
  t.comp_count,
  t.confidence,

  (t.resale_median - l.price)                                            as under_market_php,
  case when t.resale_median > 0
       then round((t.resale_median - l.price)::numeric / t.resale_median, 4)
  end                                                                    as under_market_pct,
  (t.srp_reference - l.price)                                            as under_srp_php,
  case when t.srp_reference > 0
       then round((t.srp_reference - l.price)::numeric / t.srp_reference, 4)
  end                                                                    as under_srp_pct,

  case
    when l.price is null then 'REVIEW'::public.deal_tier
    when t.comp_count < t.min_comps then 'THIN'::public.deal_tier
    when t.resale_median is null then 'THIN'::public.deal_tier
    -- far below every comp: on PH marketplaces that is usually bait, a scam,
    -- or a parts unit rather than a genuine bargain. Flag, don't celebrate.
    when l.price < t.resale_median * 0.45 then 'SUSPICIOUS'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= t.steal_pct then 'STEAL'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= t.deal_pct  then 'DEAL'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= 0.05        then 'FAIR'::public.deal_tier
    else 'SKIP'::public.deal_tier
  end                                                                    as tier
from public.listings l
join public.v_truth_table t on t.item_id = l.item_id;


-- FILE: 20260806000300_rls.sql

-- ============================================================================
-- ReSALE — row level security
-- Reference data (items, SRP, listings) is shared and readable by any signed-in
-- user; only admins may change it. Candidates are private to their owner.
-- ============================================================================

alter table public.profiles    enable row level security;
alter table public.categories  enable row level security;
alter table public.retailers   enable row level security;
alter table public.items       enable row level security;
alter table public.srp_prices  enable row level security;
alter table public.listings    enable row level security;
alter table public.candidates  enable row level security;
alter table public.ingest_keys enable row level security;

-- ---------------------------------------------------------------- profiles
create policy "read own profile"   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------- reference data
create policy "read categories" on public.categories for select to authenticated using (true);
create policy "admin categories" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "read retailers" on public.retailers for select to authenticated using (true);
create policy "admin retailers" on public.retailers for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "read items" on public.items for select to authenticated using (true);
create policy "insert items" on public.items for insert to authenticated with check (auth.uid() is not null);
create policy "update own or admin items" on public.items for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
create policy "delete admin items" on public.items for delete to authenticated using (public.is_admin());

-- SRP is the shared source of truth: anyone signed in can contribute a capture,
-- nobody can quietly rewrite someone else's.
create policy "read srp"   on public.srp_prices for select to authenticated using (true);
create policy "insert srp" on public.srp_prices for insert to authenticated with check (auth.uid() is not null);
create policy "update own srp" on public.srp_prices for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
create policy "delete own srp" on public.srp_prices for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- Listings are written by the ingest Edge Function (service role, bypasses RLS).
create policy "read listings" on public.listings for select to authenticated using (true);
create policy "manual listings" on public.listings for insert to authenticated with check (source = 'manual');
create policy "admin listings" on public.listings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete listings" on public.listings for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------- candidates
create policy "own candidates" on public.candidates for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------- ingest keys
create policy "admin ingest keys" on public.ingest_keys for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Views inherit the RLS of their base tables because they run as the invoker.
alter view public.v_latest_srp       set (security_invoker = on);
alter view public.v_item_srp         set (security_invoker = on);
alter view public.v_item_resale      set (security_invoker = on);
alter view public.v_truth_table      set (security_invoker = on);
alter view public.v_scored_listings  set (security_invoker = on);


-- FILE: 20260806000400_seed.sql

-- ============================================================================
-- ReSALE — seed data
--
-- IMPORTANT: the SRP figures below are PLACEHOLDERS so the app has something
-- to render on first run. They are not verified retail prices. Replace them
-- from the SRP admin page with real captures before you trust any margin.
-- ============================================================================

insert into public.categories (slug, name, icon) values
  ('phones',   'Phones',           'Smartphone'),
  ('laptops',  'Laptops',          'Laptop'),
  ('gpu',      'Graphics Cards',   'Cpu'),
  ('audio',    'Audio',            'Headphones'),
  ('console',  'Consoles',         'Gamepad2'),
  ('camera',   'Cameras',          'Camera'),
  ('wearable', 'Wearables',        'Watch')
on conflict (slug) do nothing;

-- PH brand-new sellers. `weight` sets how much each one moves the reference
-- SRP: official stores anchor it, grey-market sellers barely nudge it.
insert into public.retailers (slug, name, kind, website, weight) values
  ('apple-ph',    'Apple Philippines',  'official',    'https://www.apple.com/ph/',      1.00),
  ('power-mac',   'Power Mac Center',   'authorized',  'https://powermaccenter.com/',    0.90),
  ('kimstore',    'Kimstore',           'authorized',  'https://kimstore.com/',          0.85),
  ('datablitz',   'DataBlitz',          'authorized',  'https://www.datablitz.com.ph/',  0.85),
  ('pc-express',  'PC Express',         'authorized',  'https://pcx.com.ph/',            0.85),
  ('villman',     'Villman Computers',  'authorized',  'https://villman.com/',           0.80),
  ('dynaquest',   'DynaQuest PC',       'authorized',  'https://dynaquestpc.com/',       0.75),
  ('abenson',     'Abenson',            'authorized',  'https://abenson.com/',           0.80),
  ('lazada-ph',   'Lazada PH (LazMall)','marketplace', 'https://www.lazada.com.ph/',     0.55),
  ('shopee-ph',   'Shopee PH (Mall)',   'marketplace', 'https://shopee.ph/',             0.55),
  ('greenhills',  'Greenhills / grey',  'grey',        null,                             0.25)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- items
insert into public.items
  (slug, brand, model, variant, category_id, match_any, match_none,
   price_floor, price_ceiling, min_comps, deal_pct, steal_pct, release_year)
values
  ('iphone-13-128',  'Apple',  'iPhone 13',       '128GB',
   (select id from public.categories where slug='phones'),
   array['iphone 13','iphone13'],
   array['mini','pro','case','cover','screen','for parts','defective','cracked','icloud','locked','swap','replica','clone'],
   12000, 40000, 6, 0.180, 0.300, 2021),

  ('iphone-15-128',  'Apple',  'iPhone 15',       '128GB',
   (select id from public.categories where slug='phones'),
   array['iphone 15','iphone15'],
   array['pro','plus','case','cover','for parts','icloud','locked','replica','clone'],
   25000, 60000, 6, 0.150, 0.280, 2023),

  ('s24-ultra-256',  'Samsung','Galaxy S24 Ultra','256GB',
   (select id from public.categories where slug='phones'),
   array['s24 ultra','s24ultra','galaxy s24 ultra'],
   array['case','cover','screen','for parts','cracked','replica','clone'],
   35000, 90000, 6, 0.180, 0.300, 2024),

  ('rtx-3060-12g',   'NVIDIA', 'RTX 3060',        '12GB',
   (select id from public.categories where slug='gpu'),
   array['rtx 3060','rtx3060','3060 12gb'],
   array['3060 ti','3060ti','laptop','for parts','defective','no display'],
   5000, 20000, 6, 0.180, 0.300, 2021),

  ('rtx-4070-super', 'NVIDIA', 'RTX 4070 Super',  '12GB',
   (select id from public.categories where slug='gpu'),
   array['4070 super','rtx4070 super'],
   array['ti','laptop','for parts','defective'],
   20000, 60000, 6, 0.150, 0.260, 2024),

  ('airpods-pro-2',  'Apple',  'AirPods Pro',     '2nd gen',
   (select id from public.categories where slug='audio'),
   array['airpods pro 2','airpods pro gen 2','airpods pro 2nd'],
   array['case only','replica','clone','oem','1:1','left only','right only'],
   3000, 16000, 6, 0.200, 0.320, 2022),

  ('ps5-slim-disc',  'Sony',   'PlayStation 5 Slim','Disc',
   (select id from public.categories where slug='console'),
   array['ps5 slim','playstation 5 slim'],
   array['digital','for parts','controller only','defective','disc drive only'],
   15000, 45000, 6, 0.150, 0.270, 2023),

  ('mbair-m2-256',   'Apple',  'MacBook Air M2',  '8GB/256GB',
   (select id from public.categories where slug='laptops'),
   array['macbook air m2','mba m2','air m2'],
   array['m1','m3','for parts','cracked','no charger','defective'],
   30000, 80000, 6, 0.150, 0.270, 2022),

  ('switch-oled',    'Nintendo','Switch OLED',    '64GB',
   (select id from public.categories where slug='console'),
   array['switch oled','nintendo switch oled'],
   array['lite','for parts','joycon only','defective','drift'],
   9000, 25000, 6, 0.180, 0.300, 2021),

  ('galaxy-watch6',  'Samsung','Galaxy Watch 6',  '44mm',
   (select id from public.categories where slug='wearable'),
   array['galaxy watch 6','watch6'],
   array['classic','strap only','band only','replica','for parts'],
   5000, 20000, 6, 0.200, 0.320, 2023)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- SRP captures
-- PLACEHOLDER values. Verify each one before relying on the margin numbers.
insert into public.srp_prices (item_id, retailer_id, price, in_stock, captured_at, note)
select i.id, r.id, v.price, true, current_date, 'Seed placeholder — verify'
from (values
  ('iphone-13-128',  'apple-ph',   40990),
  ('iphone-13-128',  'power-mac',  40990),
  ('iphone-13-128',  'kimstore',   38990),
  ('iphone-13-128',  'lazada-ph',  37450),
  ('iphone-15-128',  'apple-ph',   50990),
  ('iphone-15-128',  'power-mac',  50990),
  ('iphone-15-128',  'kimstore',   48990),
  ('iphone-15-128',  'shopee-ph',  47990),
  ('s24-ultra-256',  'abenson',    84990),
  ('s24-ultra-256',  'kimstore',   82990),
  ('s24-ultra-256',  'lazada-ph',  79990),
  ('rtx-3060-12g',   'pc-express', 15995),
  ('rtx-3060-12g',   'dynaquest',  15500),
  ('rtx-3060-12g',   'villman',    16200),
  ('rtx-4070-super', 'pc-express', 39995),
  ('rtx-4070-super', 'dynaquest',  38900),
  ('rtx-4070-super', 'villman',    40500),
  ('airpods-pro-2',  'apple-ph',   14990),
  ('airpods-pro-2',  'power-mac',  14990),
  ('airpods-pro-2',  'kimstore',   13990),
  ('airpods-pro-2',  'shopee-ph',  12990),
  ('ps5-slim-disc',  'datablitz',  30995),
  ('ps5-slim-disc',  'abenson',    31490),
  ('ps5-slim-disc',  'lazada-ph',  29990),
  ('mbair-m2-256',   'apple-ph',   64990),
  ('mbair-m2-256',   'power-mac',  64990),
  ('mbair-m2-256',   'kimstore',   61990),
  ('switch-oled',    'datablitz',  19995),
  ('switch-oled',    'abenson',    20490),
  ('switch-oled',    'shopee-ph',  18990),
  ('galaxy-watch6',  'abenson',    17990),
  ('galaxy-watch6',  'kimstore',   16990),
  ('galaxy-watch6',  'lazada-ph',  15490)
) as v(item_slug, retailer_slug, price)
join public.items i     on i.slug = v.item_slug
join public.retailers r on r.slug = v.retailer_slug
on conflict (item_id, retailer_id, captured_at) do nothing;

-- ---------------------------------------------------------------- sample listings
-- Synthetic resale comps so the truth table renders on a fresh install.
-- Delete them once your real Carousell / Facebook ingest is running:
--   delete from public.listings where uid like 'seed:%';
insert into public.listings
  (uid, source, native_id, item_id, title, url, price, condition, location, posted_at, raw)
select
  'seed:' || i.slug || ':' || g,
  (array['facebook','carousell']::public.listing_source[])[1 + (g % 2)],
  'seed-' || i.slug || '-' || g,
  i.id,
  i.brand || ' ' || i.model || ' ' || coalesce(i.variant,'') ||
    (array[' - complete w/ box',' rush sale',' smooth, no issues',' good condition',' w/ receipt'])[1 + (g % 5)],
  'https://example.com/seed/' || i.slug || '/' || g,
  -- centre the synthetic market ~30% under the reference SRP, then scatter it
  greatest(
    i.price_floor,
    round(srp.srp_reference * 0.70 * (0.82 + ((g * 37) % 40)::numeric / 100))::int
  ),
  (array['used','like_new','used','open_box','used'])[1 + (g % 5)]::public.listing_condition,
  (array['Quezon City','Makati','Cebu City','Davao City','Pasig','Cavite','Taguig'])[1 + (g % 7)],
  now() - (g || ' days')::interval,
  '{"seed": true}'::jsonb
from public.items i
join public.v_item_srp srp on srp.item_id = i.id
cross join generate_series(1, 14) g
on conflict (uid) do nothing;


-- FILE: 20260806000500_grants.sql

-- ============================================================================
-- ReSALE — grants
-- RLS decides which rows you see; grants decide whether you may look at all.
-- Views created after the project was provisioned don't pick up Supabase's
-- default privileges, so they are granted explicitly here.
-- ============================================================================

grant usage on schema public to anon, authenticated;

grant select on
  public.v_latest_srp,
  public.v_item_srp,
  public.v_item_resale,
  public.v_truth_table,
  public.v_scored_listings
to authenticated;

grant execute on function public.is_admin() to authenticated;

-- Anything added later inherits the same shape.
alter default privileges in schema public
  grant select on tables to authenticated;


-- FILE: 20260806000600_gadgets_live.sql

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


-- FILE: 20260806000700_quickadd.sql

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

