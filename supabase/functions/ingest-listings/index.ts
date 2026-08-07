/**
 * POST /functions/v1/ingest-listings
 *
 * Takes listings from whatever collector you run for Carousell / Facebook
 * Marketplace, normalises them, matches each one to a canonical item, and
 * upserts by stable uid so re-running a scrape doesn't duplicate anything.
 *
 * Auth: x-ingest-key header, checked against the sha256 hashes in
 * public.ingest_keys. Runs with the service role so it can write listings
 * without loosening the RLS policies the browser is held to.
 *
 * Body:
 *   { "source": "carousell", "listings": [ { ... }, ... ] }
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, json } from "../_shared/cors.ts";
import { matchItem, normalize, type ListingSource, type MatchableItem } from "../_shared/normalize.ts";

const VALID_SOURCES: ListingSource[] = ["facebook", "carousell", "shopee", "lazada", "manual", "other"];
const MAX_BATCH = 1000;

async function sha256(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // ------------------------------------------------------------- auth
  const rawKey = req.headers.get("x-ingest-key");
  if (!rawKey) return json({ error: "Missing x-ingest-key header." }, 401);

  const keyHash = await sha256(rawKey);
  const { data: keyRow } = await supabase
    .from("ingest_keys")
    .select("id, is_active")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!keyRow?.is_active) return json({ error: "Invalid or disabled ingest key." }, 401);

  // ------------------------------------------------------------- body
  let body: { source?: string; listings?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }

  const source = (body.source ?? "other") as ListingSource;
  if (!VALID_SOURCES.includes(source)) {
    return json({ error: `source must be one of ${VALID_SOURCES.join(", ")}` }, 400);
  }
  if (!Array.isArray(body.listings) || body.listings.length === 0) {
    return json({ error: "listings must be a non-empty array." }, 400);
  }
  if (body.listings.length > MAX_BATCH) {
    return json({ error: `Batch too large. Send at most ${MAX_BATCH} listings.` }, 413);
  }

  // ------------------------------------------------------------- match + upsert
  const { data: items, error: itemsError } = await supabase
    .from("items")
    .select("id, match_any, match_none")
    .eq("is_active", true);

  if (itemsError) return json({ error: itemsError.message }, 500);

  const rows = [];
  let skipped = 0;
  let unmatched = 0;

  for (const raw of body.listings) {
    const n = await normalize(raw as Record<string, unknown>, source);
    if (!n) { skipped += 1; continue; }

    const itemId = matchItem(n.title, (items ?? []) as MatchableItem[]);
    // Listings that match nothing are stored anyway — they cost little and let
    // you discover items worth adding to the catalog later.
    if (!itemId) unmatched += 1;

    rows.push({ ...n, item_id: itemId, ingested_at: new Date().toISOString() });
  }

  if (rows.length === 0) {
    return json({ inserted: 0, skipped, unmatched: 0, message: "Nothing usable in the batch." });
  }

  const { error: upsertError, count } = await supabase
    .from("listings")
    .upsert(rows, { onConflict: "uid", count: "exact" });

  if (upsertError) return json({ error: upsertError.message }, 500);

  await supabase
    .from("ingest_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyRow.id);

  return json({
    received: body.listings.length,
    upserted: count ?? rows.length,
    matched: rows.length - unmatched,
    unmatched,
    skipped,
  });
});
