/**
 * POST /functions/v1/rematch-listings
 *
 * Re-runs item matching over stored listings. Worth calling after you add a new
 * item or change its matching rules — listings that arrived before the item
 * existed were stored with item_id = null and would otherwise stay invisible.
 *
 * Auth: same ingest key as the ingest endpoint.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, json } from "../_shared/cors.ts";
import { matchItem, type MatchableItem } from "../_shared/normalize.ts";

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

  const rawKey = req.headers.get("x-ingest-key");
  if (!rawKey) return json({ error: "Missing x-ingest-key header." }, 401);

  const { data: keyRow } = await supabase
    .from("ingest_keys")
    .select("id, is_active")
    .eq("key_hash", await sha256(rawKey))
    .maybeSingle();
  if (!keyRow?.is_active) return json({ error: "Invalid or disabled ingest key." }, 401);

  const { onlyUnmatched = true } = await req.json().catch(() => ({}));

  const { data: items } = await supabase
    .from("items")
    .select("id, match_any, match_none")
    .eq("is_active", true);

  let query = supabase.from("listings").select("id, title, item_id").limit(5000);
  if (onlyUnmatched) query = query.is("item_id", null);

  const { data: listings, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const updates = (listings ?? [])
    .map((l) => ({ id: l.id, item_id: matchItem(l.title, (items ?? []) as MatchableItem[]) }))
    .filter((u) => u.item_id !== null);

  for (const u of updates) {
    await supabase.from("listings").update({ item_id: u.item_id }).eq("id", u.id);
  }

  return json({ scanned: listings?.length ?? 0, rematched: updates.length });
});
