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
