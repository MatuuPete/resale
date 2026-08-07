# Edge Functions

## Deploying

```bash
supabase functions deploy ingest-listings
supabase functions deploy rematch-listings
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.

## Creating an ingest key

Keys are stored hashed. Generate one, hash it, insert the hash, and keep the
raw value somewhere safe — it is never recoverable from the database.

```bash
KEY=$(openssl rand -hex 32)
HASH=$(printf '%s' "$KEY" | openssl dgst -sha256 | awk '{print $NF}')
echo "raw key (save this): $KEY"
echo "insert into public.ingest_keys (label, key_hash) values ('carousell-scraper', '$HASH');"
```

## Where the listings come from

These functions accept listings; they do not scrape. Facebook Marketplace and
Carousell both prohibit automated scraping in their terms and actively block
it, and an edge function scraping from Supabase's IP range would be shut out
almost immediately. Run your collector wherever you like — a paid listings API,
an Apify actor, or a script on your own machine — and POST the results here.
Check each platform's terms before you point anything at them.
