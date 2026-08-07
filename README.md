# ReSALE

Brand-new Philippine SRP on one side, the live resale market on the other, and
the margin between them. Built for people who buy secondhand to resell and want
to know the number before they get on a jeepney.

- **Frontend** — React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router
- **Backend** — Supabase (PostgreSQL, Auth, Edge Functions on Deno)

---

## What it actually does

| Page | What it answers |
| --- | --- |
| **Truth Table** | For every tracked item: brand-new SRP, resale median, how far the used market has depreciated, and the buy→sell spread you can work in. |
| **Item detail** | Where the asking prices cluster, SRP broken down by retailer, every matched listing, and a margin calculator. |
| **Live Deals** | Every listing scored against its item — Steal, Deal, Fair, Suspicious, or Skip. |
| **Candidates** | Your shortlist, with capital committed and projected net across all open positions. |
| **SRP Manager** | Where brand-new retail prices get recorded. One capture per item, per store, per day, so you build price history. |
| **Import** | CSV upload, plus the ingest endpoint for your Carousell / Facebook collector. |

---

## Setup

### 1. Install

```bash
npm install
cp .env.example .env
```

### 2. Create a Supabase project

At [supabase.com](https://supabase.com/dashboard) → **New project**. Once it's up,
go to **Project Settings → API** and copy the **Project URL** and the **anon public**
key into `.env`:

```
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

### 3. Run the migrations

Easiest path — open **SQL Editor** in the dashboard and paste each file in
`supabase/migrations/` in filename order:

1. `20260806000100_init.sql` — tables, enums, triggers
2. `20260806000200_views.sql` — the truth table and scored listings views
3. `20260806000300_rls.sql` — row level security
4. `20260806000400_seed.sql` — retailers, categories, sample items and comps
5. `20260806000500_grants.sql` — view grants

Or with the CLI:

```bash
npx supabase link --project-ref <your-ref>
npx supabase db push
```

### 4. Run it

```bash
npm run dev
```

Open http://localhost:5173, create an account at `/signup`, and the app is at `/app`.

> Email confirmation is on by default in Supabase. For local development turn it
> off under **Authentication → Providers → Email**, or confirm the user manually
> in the dashboard.

### 5. Make yourself an admin

Admins can edit retailers, categories and any item. In the SQL editor:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

---

## About the seed data

**The SRP figures in the seed migration are placeholders.** They exist so the
truth table renders something on a fresh install — they are not verified retail
prices. Replace them from the SRP Manager before you trust any margin the app
shows you.

The sample listings are synthetic too. Clear them once real data is flowing:

```sql
delete from public.listings where uid like 'seed:%';
```

---

## Getting real listings in

The ingest function **accepts** listings; it doesn't scrape. Facebook
Marketplace and Carousell both prohibit automated scraping in their terms and
actively block it, and an edge function scraping from Supabase's IP range would
be cut off quickly. Run your collector wherever you like — a paid listings API,
an Apify actor, or a script on your own machine — and POST the results in.
Check each platform's terms before you point anything at them.

Deploy the functions:

```bash
npx supabase functions deploy ingest-listings
npx supabase functions deploy rematch-listings
```

Create a key (stored hashed — save the raw value, it isn't recoverable):

```bash
KEY=$(openssl rand -hex 32)
HASH=$(printf '%s' "$KEY" | openssl dgst -sha256 | awk '{print $NF}')
echo "raw key: $KEY"
# then, in the SQL editor:
# insert into public.ingest_keys (label, key_hash) values ('my-scraper', '<HASH>');
```

Send listings:

```bash
curl -X POST "$SUPABASE_URL/functions/v1/ingest-listings" \
  -H "content-type: application/json" \
  -H "x-ingest-key: $KEY" \
  -d '{
    "source": "carousell",
    "listings": [{
      "native_id": "1234567",
      "title": "iPhone 13 128GB complete with box",
      "url": "https://www.carousell.ph/p/1234567",
      "price": "₱26,500",
      "location": "Quezon City",
      "posted_at": "2026-08-01T09:12:00Z"
    }]
  }'
```

Listings are upserted on a stable `uid`, so re-running a scrape updates rather
than duplicates. After adding a new item or changing its matching rules, call
`rematch-listings` to sweep up listings that arrived before the item existed.

---

## How the numbers are worked out

**Reference SRP** is a weighted mean across the latest capture from each
retailer. Weight is per-retailer: Apple PH sits at 1.00, Lazada at 0.55, grey
market at 0.25. One rogue marketplace price can't drag the anchor around.

**Resale median**, not average — one ₱90,000 troll listing shouldn't move your
reference price. Built from priced, unsold listings in the last 45 days that sit
inside each item's floor/ceiling band. Anything outside the band is treated as a
parts unit or a different product and never enters the calculation.

**Spread** is the 25th percentile up to the median: the realistic buy and sell
points, not the cheapest and dearest listing you could theoretically find.

**Verdicts** compare a listing to its item's median: ≥30% under is a Steal, ≥18%
a Deal, ≥5% Fair. Below six comps an item shows *thin* and no verdict at all —
three asking prices are not a market.

**Suspicious** catches listings far below every comp. Two independent bounds
must both be cleared (a MAD-based sigma bound and a flat percentage), because
tightly clustered comps make MAD tiny and the sigma test alone would brand every
real bargain a scam. On PH marketplaces that pattern is usually bait, a locked
device, or a parts unit.

### What the numbers can't tell you

Everything here is built on **asking prices**, because that's what marketplaces
publish. Real sale prices run below asking, and how far below is something only
your own sales history can tell you. Treat the median as the top of your
expected sell range, not the middle of it.

---

## Project layout

```
src/
  components/
    ui/          shadcn/ui primitives
    layout/      site header/footer, app shell, page header
    marketing/   landing page pieces
  hooks/         useAuth, useData (React Query)
  lib/           pricing engine, matching, supabase client, utils
  pages/         one file per route
  types/         database types
supabase/
  migrations/    schema, views, RLS, seed, grants
  functions/     ingest-listings, rematch-listings
legacy-bot/      the original Discord bot this replaced
```

## Commands

```bash
npm run dev        # dev server
npm run build      # typecheck + production build
npm run typecheck  # types only
npm run preview    # serve the build
```
