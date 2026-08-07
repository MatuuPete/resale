/**
 * Shared listing normalisation. Providers disagree about field names, price
 * formats and date encodings, so everything gets funnelled through here before
 * it reaches the database.
 */

export type ListingSource = "facebook" | "carousell" | "shopee" | "lazada" | "manual" | "other";

export interface RawListing {
  [key: string]: unknown;
}

export interface NormalizedListing {
  uid: string;
  source: ListingSource;
  native_id: string | null;
  title: string;
  url: string;
  price: number | null;
  condition: string;
  location: string | null;
  seller_name: string | null;
  image_url: string | null;
  posted_at: string | null;
  raw: RawListing;
}

const FREE_TOKENS = new Set(["free", "libre", "giveaway"]);

/**
 * Whole pesos, or null when there is genuinely nothing to parse.
 * null is a first-class answer: "PM for price" listings are still worth
 * seeing, they just can't be scored.
 */
export function parsePrice(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return raw > 0 ? Math.round(raw) : null;

  const text = String(raw).trim().toLowerCase();
  if (!text) return null;
  if (FREE_TOKENS.has(text)) return 0;

  // Ranges are ambiguous — don't guess at which end the seller means.
  if (/\d\s*(?:-|–|to)\s*\d/.test(text)) return null;

  const m = text.match(/(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i);
  if (!m) return null;

  let value = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  if (m[2]) value *= 1000;

  value = Math.round(value);
  return value > 0 ? value : null;
}

const CONDITION_HINTS: [RegExp, string][] = [
  [/\b(brand ?new|bnew|sealed|unopened)\b/i, "brand_new"],
  [/\b(open ?box|openline box)\b/i, "open_box"],
  [/\b(like ?new|mint|9\.5\/10|10\/10)\b/i, "like_new"],
  [/\b(for ?parts|defective|not working|sira|repair)\b/i, "for_parts"],
  [/\b(used|second ?hand|preloved|pre-?owned)\b/i, "used"],
];

export function inferCondition(title: string, given?: unknown): string {
  const explicit = typeof given === "string" ? given.toLowerCase().replace(/[\s-]/g, "_") : "";
  const allowed = ["brand_new", "open_box", "like_new", "used", "for_parts", "unknown"];
  if (allowed.includes(explicit)) return explicit;
  for (const [re, value] of CONDITION_HINTS) {
    if (re.test(title)) return value;
  }
  return "unknown";
}

export function parseDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    // Epoch seconds vs milliseconds — providers use both.
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(String(raw).replace("Z", "+00:00"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function makeUid(source: string, nativeId: string, url: string): Promise<string> {
  const base = nativeId ? `${source}:${nativeId}` : `${source}:${url}`;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(base));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);
}

function pick(d: RawListing, keys: string[]): unknown {
  for (const k of keys) {
    const v = d[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

export async function normalize(d: RawListing, source: ListingSource): Promise<NormalizedListing | null> {
  const title = String(pick(d, ["title", "name", "marketplace_listing_title"]) ?? "").trim();
  const url = String(pick(d, ["url", "link", "permalink", "listingUrl"]) ?? "").trim();
  if (!title || !url) return null;

  const nativeId = pick(d, ["native_id", "id", "listing_id", "itemId"]);
  const nativeIdStr = nativeId === null ? "" : String(nativeId);

  return {
    uid: await makeUid(source, nativeIdStr, url),
    source,
    native_id: nativeIdStr || null,
    title,
    url,
    price: parsePrice(pick(d, ["price", "amount", "listing_price", "formatted_price"])),
    condition: inferCondition(title, pick(d, ["condition"])),
    location: (pick(d, ["location", "city", "locationText"]) as string | null) ?? null,
    seller_name: (pick(d, ["seller_name", "seller", "sellerName"]) as string | null) ?? null,
    image_url: (pick(d, ["image_url", "image", "thumbnail", "primary_photo"]) as string | null) ?? null,
    posted_at: parseDate(pick(d, ["posted_at", "createdAt", "created_at", "listedAt"])),
    raw: d,
  };
}

// ---------------------------------------------------------------- matching

export interface MatchableItem {
  id: string;
  match_any: string[];
  match_none: string[];
}

/** Same rules as the client so imports and ingest never disagree. */
export function matchItem(title: string, items: MatchableItem[]): string | null {
  const t = title.toLowerCase().replace(/\s+/g, " ");
  for (const item of items) {
    if (!item.match_any?.length) continue;
    if (!item.match_any.some((term) => t.includes(term))) continue;
    if (item.match_none?.some((term) => t.includes(term))) continue;
    return item.id;
  }
  return null;
}
