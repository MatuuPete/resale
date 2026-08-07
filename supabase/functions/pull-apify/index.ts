/**
 * POST /functions/v1/pull-apify
 *
 * Runs the configured Apify actors for Carousell / Facebook Marketplace and
 * feeds their results through the same normalisation as manual ingest.
 *
 * Apify runs the collectors, not us. That is the point: they carry the
 * operational and compliance burden of talking to those platforms, and you get
 * a plain JSON dataset back. Check each actor's own terms, and each platform's,
 * before switching a source on.
 *
 * Body (all optional):
 *   { "source_id": "<uuid>",   // run one configured source instead of all
 *     "wait_secs": 120 }       // how long to wait for the run to finish
 *
 * Secrets required: APIFY_TOKEN
 * Auth: x-ingest-key
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, json } from "../_shared/cors.ts";
import { matchItem, normalize, type ListingSource, type MatchableItem } from "../_shared/normalize.ts";

const APIFY = "https://api.apify.com/v2";

async function sha256(input: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Start an actor and wait for it to settle. Apify's run-sync endpoint caps out
 * well before a big marketplace crawl finishes, so we start async and poll.
 */
async function runActor(
  actorId: string,
  input: unknown,
  token: string,
  waitSecs: number,
): Promise<{ runId: string; datasetId: string; status: string }> {
  const start = await fetch(
    `${APIFY}/acts/${encodeURIComponent(actorId)}/runs?token=${token}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input ?? {}),
    },
  );
  if (!start.ok) throw new Error(`Apify start failed: HTTP ${start.status} ${await start.text()}`);

  const { data } = await start.json();
  const runId = data.id as string;
  const datasetId = data.defaultDatasetId as string;

  const deadline = Date.now() + waitSecs * 1000;
  let status = data.status as string;

  while (Date.now() < deadline && ["READY", "RUNNING"].includes(status)) {
    await new Promise((r) => setTimeout(r, 5000));
    const poll = await fetch(`${APIFY}/actor-runs/${runId}?token=${token}`);
    if (!poll.ok) break;
    status = (await poll.json()).data.status;
  }

  return { runId, datasetId, status };
}

async function fetchDataset(datasetId: string, token: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(`${APIFY}/datasets/${datasetId}/items?token=${token}&clean=true&limit=1000`);
  if (!res.ok) throw new Error(`Apify dataset fetch failed: HTTP ${res.status}`);
  return await res.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const token = Deno.env.get("APIFY_TOKEN");
  if (!token) {
    return json({
      error: "APIFY_TOKEN is not set. Run: supabase secrets set APIFY_TOKEN=apify_api_xxx",
    }, 500);
  }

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

  const body = await req.json().catch(() => ({}));
  const waitSecs = Math.min(Number(body.wait_secs) || 120, 280);

  let q = supabase.from("apify_sources").select("*").eq("is_active", true);
  if (body.source_id) q = q.eq("id", body.source_id);
  const { data: sources, error } = await q;

  if (error) return json({ error: error.message }, 500);
  if (!sources?.length) {
    return json({ ran: 0, message: "No active Apify sources. Enable one in apify_sources first." });
  }

  const { data: items } = await supabase
    .from("items").select("id, match_any, match_none").eq("is_active", true);

  const report: Record<string, unknown>[] = [];

  for (const src of sources) {
    try {
      if (src.actor_id.startsWith("REPLACE_")) {
        throw new Error("actor_id is still the placeholder — set a real Apify actor id.");
      }

      const run = await runActor(src.actor_id, src.run_input, token, waitSecs);

      if (!["SUCCEEDED", "RUNNING"].includes(run.status)) {
        throw new Error(`Run ended ${run.status}`);
      }

      const raw = await fetchDataset(run.datasetId, token);
      const rows = [];
      let unmatched = 0;

      for (const r of raw) {
        const n = await normalize(r, src.source as ListingSource);
        if (!n) continue;
        const itemId = matchItem(n.title, (items ?? []) as MatchableItem[]);
        if (!itemId) unmatched += 1;
        rows.push({ ...n, item_id: itemId, ingested_at: new Date().toISOString() });
      }

      let upserted = 0;
      if (rows.length) {
        const { error: upErr, count } = await supabase
          .from("listings").upsert(rows, { onConflict: "uid", count: "exact" });
        if (upErr) throw new Error(upErr.message);
        upserted = count ?? rows.length;
      }

      await supabase.from("apify_sources").update({
        last_run_at: new Date().toISOString(),
        last_run_id: run.runId,
        last_result: `${run.status}: ${upserted} upserted, ${unmatched} unmatched`,
      }).eq("id", src.id);

      report.push({
        label: src.label, status: run.status, fetched: raw.length,
        upserted, matched: rows.length - unmatched, unmatched,
      });
    } catch (e) {
      const message = (e as Error).message;
      await supabase.from("apify_sources").update({
        last_run_at: new Date().toISOString(), last_result: `ERROR: ${message}`,
      }).eq("id", src.id);
      report.push({ label: src.label, error: message });
    }
  }

  return json({ ran: sources.length, report });
});
