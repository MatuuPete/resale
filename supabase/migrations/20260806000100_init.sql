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
