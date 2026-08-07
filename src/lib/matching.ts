import type { Item } from "@/types/database";

/**
 * Decide which canonical item a listing title belongs to.
 * Mirrors the SQL/edge-function logic so client-side imports and server-side
 * ingest agree on the answer.
 */
export function matchItem(title: string, items: Item[]): Item | null {
  const t = title.toLowerCase().replace(/\s+/g, " ");
  for (const item of items) {
    if (item.match_any.length === 0) continue;
    if (!item.match_any.some((term) => t.includes(term))) continue;
    if (item.match_none.some((term) => t.includes(term))) continue;
    return item;
  }
  return null;
}

const FREE_TOKENS = new Set(["free", "libre", "giveaway"]);

/**
 * Best-effort parse of a marketplace price into whole pesos.
 * Returns null when there is genuinely no usable number — "PM for price",
 * empty, or a range we shouldn't guess at. Those listings still get stored;
 * they just land in the REVIEW tier instead of being scored.
 */
export function parsePrice(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return raw > 0 ? Math.round(raw) : null;

  const text = String(raw).trim().toLowerCase();
  if (!text) return null;
  if (FREE_TOKENS.has(text)) return 0;

  // "5000-7000" is ambiguous. Treat as unpriced rather than picking one end.
  if (/\d\s*(?:-|–|to)\s*\d/.test(text)) return null;

  const m = text.match(/(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i);
  if (!m) return null;

  let value = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  if (m[2]) value *= 1000;

  value = Math.round(value);
  return value > 0 ? value : null;
}

/** Stable cross-run identity. Some sources rotate ids; the URL stays put. */
export async function listingUid(source: string, nativeId: string, url: string): Promise<string> {
  const base = nativeId ? `${source}:${nativeId}` : `${source}:${url}`;
  const bytes = new TextEncoder().encode(base);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);
}
