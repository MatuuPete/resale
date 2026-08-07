/**
 * POST /functions/v1/refresh-srp
 *
 * Walks public.retailer_products and reads the current brand-new price for
 * each mapping, writing one dated srp_prices row per item per retailer.
 *
 * Kimstore, DataBlitz, PC Express and most PH gadget retailers run on Shopify,
 * which publishes a structured product feed at /products/<handle>.js. That is
 * the storefront's own endpoint — the same JSON their product page consumes —
 * so we read it directly instead of scraping rendered HTML, which breaks on
 * every theme change.
 *
 * Auth: x-ingest-key, same as the other functions.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, json } from "../_shared/cors.ts";

async function sha256(input: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface ShopifyVariant {
  id: number;
  title: string;
  price: number | string;
  available: boolean;
}

/**
 * Shopify reports prices two different ways depending on the endpoint:
 * /products/<handle>.js gives integer cents, /products.json gives a decimal
 * string. Normalise both to whole pesos.
 */
function toPesos(raw: number | string): number | null {
  if (typeof raw === "number") return Math.round(raw / 100);
  const n = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

function originOf(url: string): string {
  return new URL(url).origin;
}

/** Pick the variant we actually track, or the cheapest available one. */
function chooseVariant(variants: ShopifyVariant[], match: string | null): ShopifyVariant | null {
  if (!variants?.length) return null;

  if (match) {
    const needle = match.toLowerCase().replace(/\s+/g, "");
    const hit = variants.find((v) =>
      String(v.title).toLowerCase().replace(/\s+/g, "").includes(needle));
    if (hit) return hit;
  }

  // Prefer something in stock; an out-of-stock price is stale by definition.
  const inStock = variants.filter((v) => v.available);
  const pool = inStock.length ? inStock : variants;
  return pool.reduce((cheapest, v) => {
    const a = toPesos(v.price) ?? Infinity;
    const b = toPesos(cheapest.price) ?? Infinity;
    return a < b ? v : cheapest;
  }, pool[0]);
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
    .from("ingest_keys").select("id, is_active")
    .eq("key_hash", await sha256(rawKey)).maybeSingle();
  if (!keyRow?.is_active) return json({ error: "Invalid or disabled ingest key." }, 401);

  const { data: mappings, error } = await supabase
    .from("retailer_products")
    .select("id, item_id, retailer_id, handle, product_url, variant_match, fetch_mode")
    .eq("is_active", true)
    .eq("fetch_mode", "shopify");

  if (error) return json({ error: error.message }, 500);
  if (!mappings?.length) return json({ checked: 0, updated: 0, message: "No active mappings." });

  const today = new Date().toISOString().slice(0, 10);
  const results: Record<string, unknown>[] = [];
  let updated = 0;

  for (const m of mappings) {
    const handle = m.handle ?? m.product_url.split("/").pop()?.split("?")[0];
    const endpoint = `${originOf(m.product_url)}/products/${handle}.js`;

    try {
      const res = await fetch(endpoint, {
        headers: {
          // Identify ourselves honestly rather than impersonating a browser.
          "user-agent": "ReSALE-price-check/1.0 (+personal resale price tracker)",
          "accept": "application/json",
        },
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const product = await res.json() as { title: string; variants: ShopifyVariant[] };
      const variant = chooseVariant(product.variants, m.variant_match);
      if (!variant) throw new Error("No variants on product");

      const price = toPesos(variant.price);
      if (price === null) throw new Error(`Unparseable price: ${variant.price}`);

      const { error: upsertErr } = await supabase.from("srp_prices").upsert({
        item_id: m.item_id,
        retailer_id: m.retailer_id,
        price,
        in_stock: Boolean(variant.available),
        source_url: m.product_url,
        captured_at: today,
        note: `Auto: ${product.title} — ${variant.title}`,
      }, { onConflict: "item_id,retailer_id,captured_at" });

      if (upsertErr) throw new Error(upsertErr.message);

      await supabase.from("retailer_products")
        .update({ last_ok_at: new Date().toISOString(), last_error: null })
        .eq("id", m.id);

      updated += 1;
      results.push({ url: m.product_url, variant: variant.title, price, in_stock: variant.available });
    } catch (e) {
      const message = (e as Error).message;
      await supabase.from("retailer_products").update({ last_error: message }).eq("id", m.id);
      results.push({ url: m.product_url, error: message });
    }

    // Courtesy gap. These are small shops, not CDNs.
    await new Promise((r) => setTimeout(r, 600));
  }

  return json({ checked: mappings.length, updated, results });
});
