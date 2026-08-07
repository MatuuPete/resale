# Getting live data in

Two halves, and they work very differently.

| | Brand-new SRP | Resale listings |
| --- | --- | --- |
| Source | PH retailer storefronts | Carousell, Facebook Marketplace |
| How | `refresh-srp` reads their public product feed | Apify actors, via `pull-apify` |
| Cost | Free | Apify credits |
| Runs | On demand or scheduled | On demand or scheduled |

---

## What was thrown away

Migration `20260806000600_gadgets_live.sql` deletes every invented number from
the first seed:

- all `seed:%` listings (they pointed at `example.com`)
- every SRP row noted `Seed placeholder — verify`
- non-gadget categories

Nothing fabricated remains. What replaces it is either fetched live or carries
a `source_url` you can click.

---

## SRP: automatic

Kimstore, DataBlitz, PC Express and most PH gadget retailers run on Shopify,
which publishes a structured product feed at `/products/<handle>.js` — the same
JSON the product page itself consumes. `refresh-srp` reads that directly rather
than scraping rendered HTML, which breaks on every theme change.

The `retailer_products` table maps item → retailer → product URL. Seeded
mappings, all confirmed against the live storefronts on 2026-08-06:

| Item | Store | Product page |
| --- | --- | --- |
| iPhone 16 128GB | Kimstore | `/products/apple-iphone-16-128gb-256gb` |
| iPhone 16 Pro 128GB | Kimstore | `/products/apple-iphone-16-pro-128gb-256gb` |
| iPhone 16 Pro Max 256GB | Kimstore | `/products/apple-iphone-16-pro-max` |
| iPhone 16e 128GB | Kimstore | `/products/apple-iphone-16e` |
| PS5 Slim Disc | DataBlitz | `/products/sony-playstation-ps5-console-slim-disc-version-cfi-2018a01` |
| DualSense | DataBlitz | `/products/ps5-dualsense-wireless-controller-cfi-zct1g-1` |

Three of these also ship with a price I read off the storefront directly:
iPhone 16 128GB at ₱49,990 (down from ₱55,999), PS5 Slim Disc at ₱40,032,
DualSense at ₱4,688. The rest fill in on first run.

### Deploy and run

```powershell
npx supabase functions deploy refresh-srp

curl.exe -X POST "$env:SUPABASE_URL/functions/v1/refresh-srp" `
  -H "x-ingest-key: $env:RESALE_INGEST_KEY"
```

It returns a per-mapping report — price, variant, stock, or the error. Failures
are written to `retailer_products.last_error` so you can see what's stale.

### Adding an item

Open the product page, take the last path segment as the handle, and insert:

```sql
insert into public.retailer_products (item_id, retailer_id, handle, product_url, variant_match)
values (
  (select id from public.items where slug = 'your-item'),
  (select id from public.retailers where slug = 'kimstore'),
  'the-product-handle',
  'https://www.kimstore.com/products/the-product-handle',
  '256GB'   -- null takes the cheapest in-stock variant
);
```

`variant_match` matters on pages selling several storage sizes under one URL —
without it you'd anchor an iPhone 16 Pro Max 256GB against the 128GB price.

### Keeping it current

PH retail moves with sales, FX and new releases. Weekly is enough:

```sql
select cron.schedule('refresh-srp-weekly', '0 3 * * 1', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/refresh-srp',
    headers := '{"x-ingest-key":"YOUR_KEY"}'::jsonb
  );
$$);
```

Enable `pg_cron` and `pg_net` under Database → Extensions first.

---

## Listings: Apify

`pull-apify` starts your configured actors, polls until they finish, pulls the
dataset, and pushes every row through the same normalisation as manual import.

### Setup

```powershell
npx supabase secrets set APIFY_TOKEN=apify_api_xxxxx
npx supabase functions deploy pull-apify
```

Then pick your actors. **The seeded rows have `REPLACE_WITH_ACTOR_ID` on
purpose** — I won't name a specific actor, because listings on the Apify store
come and go, change price, and vary a lot in quality. Search the store
yourself, read the recent reviews, run a small test, and check what the output
actually looks like before wiring it in.

```sql
update public.apify_sources
set actor_id = 'someuser/carousell-scraper',
    run_input = '{"country":"PH","searchQueries":["iphone 16","ps5 slim"],"maxItems":100}'::jsonb,
    is_active = true
where label = 'Carousell PH — gadgets';
```

Field names in `run_input` are the actor's own — copy them from its
documentation page, they are not standardised.

```powershell
curl.exe -X POST "$env:SUPABASE_URL/functions/v1/pull-apify" `
  -H "x-ingest-key: $env:RESALE_INGEST_KEY" `
  -H "content-type: application/json" `
  -d '{\"wait_secs\": 180}'
```

The normaliser handles the messy parts: `₱26,500`, `P 4.5k`, `PHP 4500` all
become `26500`; `"5000-7000"` and `"PM for price"` become null rather than a
guess; condition is inferred from title keywords like *bnew*, *preloved*,
*for parts*.

### Before you switch anything on

Facebook Marketplace and Carousell both prohibit automated scraping in their
terms. Using Apify doesn't change that — it moves who is doing it, not whether
it's permitted. Read each platform's terms, read the actor's, and decide for
yourself. Accounts do get banned for this.

After adding items or changing match rules, sweep up listings that arrived
before the item existed:

```powershell
curl.exe -X POST "$env:SUPABASE_URL/functions/v1/rematch-listings" -H "x-ingest-key: $env:RESALE_INGEST_KEY"
```

---

## The budget filter

On Dashboard, Truth Table and Live Deals. Three constraints:

- **Max I'll pay** — hides anything whose realistic entry price (25th
  percentile) is above your ceiling
- **Min worth my time** — drops small flips
- **Min net profit** — drops thin margins even when affordable, using your own
  fee and logistics assumptions

Truth Table gains a **Net after costs** column, sortable, showing projected
profit per unit at your settings.

Two deliberate choices. Items without enough comps stay visible when you're
only filtering on price — there's nothing to project yet, and hiding them would
bury things you might still want to price up. And listings with no posted price
always survive the filter: you can't rule out what you can't see, and dropping
them would quietly shrink your deal flow.

Settings persist in the browser across sessions.

---

## Still true

Everything is built on **asking prices**. Real sale prices run lower. Treat the
median as the top of your expected sell range, not the middle.
