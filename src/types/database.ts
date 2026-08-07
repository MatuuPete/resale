export type ListingSource = "facebook" | "carousell" | "shopee" | "lazada" | "manual" | "other";

export type ListingCondition =
  | "brand_new" | "open_box" | "like_new" | "used" | "for_parts" | "unknown";

export type DealTier = "STEAL" | "DEAL" | "FAIR" | "REVIEW" | "THIN" | "SUSPICIOUS" | "SKIP";

export type Confidence = "no_srp" | "thin" | "ok" | "strong";

export type CandidateStatus =
  | "watching" | "contacted" | "negotiating" | "bought" | "passed" | "sold";

export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  role: "member" | "admin";
  created_at: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
}

export interface Retailer {
  id: string;
  slug: string;
  name: string;
  kind: "official" | "authorized" | "marketplace" | "grey";
  website: string | null;
  weight: number;
  created_at: string;
}

export interface Item {
  id: string;
  slug: string;
  brand: string;
  model: string;
  variant: string | null;
  category_id: string | null;
  image_url: string | null;
  release_year: number | null;
  match_any: string[];
  match_none: string[];
  price_floor: number | null;
  price_ceiling: number | null;
  min_comps: number;
  deal_pct: number;
  steal_pct: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SrpPrice {
  id: string;
  item_id: string;
  retailer_id: string;
  price: number;
  currency: string;
  in_stock: boolean;
  source_url: string | null;
  captured_at: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface RetailerProduct {
  id: string;
  item_id: string;
  retailer_id: string;
  fetch_mode: "shopify" | "manual";
  handle: string | null;
  product_url: string;
  variant_match: string | null;
  is_active: boolean;
  last_ok_at: string | null;
  last_error: string | null;
}

export interface LatestSrp {
  item_id: string;
  retailer_id: string;
  retailer_slug: string;
  retailer_name: string;
  retailer_kind: Retailer["kind"];
  retailer_weight: number;
  price: number;
  in_stock: boolean;
  source_url: string | null;
  captured_at: string;
}

export interface Listing {
  id: string;
  uid: string;
  source: ListingSource;
  native_id: string | null;
  item_id: string | null;
  title: string;
  url: string;
  price: number | null;
  condition: ListingCondition;
  location: string | null;
  seller_name: string | null;
  image_url: string | null;
  posted_at: string | null;
  is_sold: boolean;
  raw: Record<string, unknown>;
  ingested_at: string;
}

/** One row of the truth table: brand new on the left, resale on the right. */
export interface TruthRow {
  item_id: string;
  slug: string;
  brand: string;
  model: string;
  variant: string | null;
  image_url: string | null;
  category_id: string | null;
  category_name: string | null;
  min_comps: number;
  deal_pct: number;
  steal_pct: number;
  price_floor: number | null;
  price_ceiling: number | null;

  srp_reference: number | null;
  srp_low: number | null;
  srp_high: number | null;
  srp_sources: number | null;
  srp_updated: string | null;

  resale_median: number | null;
  resale_p25: number | null;
  resale_p75: number | null;
  resale_min: number | null;
  resale_max: number | null;
  comp_count: number;
  comps_facebook: number;
  comps_carousell: number;

  depreciation_php: number | null;
  depreciation_pct: number | null;
  spread_php: number | null;
  spread_pct: number | null;
  confidence: Confidence;
}

export interface ScoredListing {
  id: string;
  uid: string;
  source: ListingSource;
  title: string;
  url: string;
  price: number | null;
  condition: ListingCondition;
  location: string | null;
  image_url: string | null;
  posted_at: string | null;
  ingested_at: string;
  is_sold: boolean;
  item_id: string;
  brand: string;
  model: string;
  variant: string | null;
  slug: string;
  srp_reference: number | null;
  resale_median: number | null;
  comp_count: number;
  confidence: Confidence;
  under_market_php: number | null;
  under_market_pct: number | null;
  under_srp_php: number | null;
  under_srp_pct: number | null;
  tier: DealTier;
}

export interface Candidate {
  id: string;
  user_id: string;
  listing_id: string | null;
  item_id: string;
  ask_price: number;
  target_buy: number | null;
  expected_sell: number | null;
  fees_pct: number;
  logistics_cost: number;
  condition: ListingCondition;
  status: CandidateStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CandidateWithItem extends Candidate {
  item: Pick<Item, "id" | "slug" | "brand" | "model" | "variant" | "image_url"> | null;
}
