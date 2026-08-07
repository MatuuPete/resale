/**
 * The margin math.
 *
 * Ported from the original bot's pricing engine, with the SRP side added:
 * the bot only knew "is this cheap versus other resale listings". A resale
 * market can drift as a whole, so we anchor against brand-new retail too.
 */

import type {
  Confidence,
  DealTier,
  ListingCondition,
  TruthRow,
} from "@/types/database";

/** Scale factor that makes a median-absolute-deviation comparable to a sigma. */
const MAD_TO_SIGMA = 1.4826;

export interface Stats {
  count: number;
  min: number;
  max: number;
  p25: number;
  median: number;
  p75: number;
  mad: number;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeStats(values: number[]): Stats {
  const sorted = [...values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { count: 0, min: 0, max: 0, p25: 0, median: 0, p75: 0, mad: 0 };
  }
  const median = percentile(sorted, 0.5);
  const deviations = sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p25: Math.round(percentile(sorted, 0.25)),
    median: Math.round(median),
    p75: Math.round(percentile(sorted, 0.75)),
    mad: Math.round(percentile(deviations, 0.5)),
  };
}

// ---------------------------------------------------------------- tiers

export interface TierInput {
  price: number | null;
  median: number | null;
  comps: number[];
  minComps: number;
  dealPct: number;
  stealPct: number;
  /** Below this fraction of median, treat as bait rather than bargain. */
  suspiciousPct?: number;
  suspiciousSigma?: number;
}

export interface TierResult {
  tier: DealTier;
  discount: number | null;
  note: string;
}

export function scoreTier(input: TierInput): TierResult {
  const {
    price, median, comps, minComps, dealPct, stealPct,
    suspiciousPct = 0.55, suspiciousSigma = 3.5,
  } = input;

  if (price === null) {
    return {
      tier: "REVIEW",
      discount: null,
      note: "No price posted. Message the seller before you plan around it.",
    };
  }
  if (comps.length < minComps || median === null || median <= 0) {
    return {
      tier: "THIN",
      discount: null,
      note: `Only ${comps.length}/${minComps} comps. Not enough market to judge this yet.`,
    };
  }

  const discount = (median - price) / median;

  // A price far below every comp is, on PH marketplaces, more often bait, a
  // scam, or a parts unit than a real bargain. Two independent bounds must
  // both be cleared: tightly clustered comps make MAD tiny, so the sigma test
  // on its own would brand every genuine bargain a scam.
  const stats = computeStats(comps);
  const sigma = stats.mad * MAD_TO_SIGMA;
  const sigmaBound = sigma > 0 ? median - suspiciousSigma * sigma : 0;
  const pctBound = median * (1 - suspiciousPct);
  if (price < Math.min(sigmaBound, pctBound)) {
    return {
      tier: "SUSPICIOUS",
      discount,
      note: "Priced far below every comp. Verify in person before sending any deposit.",
    };
  }

  if (discount >= stealPct) {
    return { tier: "STEAL", discount, note: `${(discount * 100).toFixed(0)}% under the resale median.` };
  }
  if (discount >= dealPct) {
    return { tier: "DEAL", discount, note: `${(discount * 100).toFixed(0)}% under the resale median.` };
  }
  if (discount >= 0.05) {
    return { tier: "FAIR", discount, note: "Slightly under market. Thin margin after fees." };
  }
  return { tier: "SKIP", discount, note: "At or above the resale median. No edge here." };
}

// ---------------------------------------------------------------- margin

export interface MarginInput {
  /** What you'd pay the seller. */
  buyPrice: number;
  /** What you expect to sell for. Defaults to the resale median. */
  sellPrice: number;
  /** Platform + payment fees, as a fraction of the sell price. */
  feesPct?: number;
  /** Shipping, meetup fare, cleaning, replacement parts. */
  logisticsCost?: number;
}

export interface MarginResult {
  gross: number;
  fees: number;
  net: number;
  /** Return on the cash you put in. */
  roi: number | null;
  /** Net as a fraction of the sell price. */
  netMarginPct: number | null;
  /** Highest buy price that still leaves the target net. */
  breakEvenBuy: number;
}

export function computeMargin({
  buyPrice,
  sellPrice,
  feesPct = 0,
  logisticsCost = 0,
}: MarginInput): MarginResult {
  const fees = Math.round(sellPrice * feesPct);
  const gross = sellPrice - buyPrice;
  const net = gross - fees - logisticsCost;
  const invested = buyPrice + logisticsCost;
  return {
    gross,
    fees,
    net,
    roi: invested > 0 ? net / invested : null,
    netMarginPct: sellPrice > 0 ? net / sellPrice : null,
    breakEvenBuy: Math.max(0, sellPrice - fees - logisticsCost),
  };
}

// ---------------------------------------------------------------- condition

/**
 * Rough condition multipliers against the resale median, which is dominated by
 * ordinary used units. These are starting points for the calculator, not
 * measured values — tune them once you have your own sales history.
 */
export const CONDITION_FACTOR: Record<ListingCondition, number> = {
  brand_new: 1.20,
  open_box: 1.10,
  like_new: 1.05,
  used: 1.00,
  for_parts: 0.45,
  unknown: 1.00,
};

export const CONDITION_LABEL: Record<ListingCondition, string> = {
  brand_new: "Brand new",
  open_box: "Open box",
  like_new: "Like new",
  used: "Used",
  for_parts: "For parts",
  unknown: "Unknown",
};

export function adjustForCondition(median: number, condition: ListingCondition): number {
  return Math.round(median * CONDITION_FACTOR[condition]);
}

// ---------------------------------------------------------------- presentation

export const TIER_META: Record<DealTier, { label: string; className: string; dot: string }> = {
  STEAL:      { label: "Steal",      className: "bg-lime/15 text-lime border-lime/30",             dot: "bg-lime" },
  DEAL:       { label: "Deal",       className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25", dot: "bg-emerald-400" },
  FAIR:       { label: "Fair",       className: "bg-sky-500/10 text-sky-400 border-sky-500/25",    dot: "bg-sky-400" },
  REVIEW:     { label: "No price",   className: "bg-amber-500/10 text-amber-400 border-amber-500/25", dot: "bg-amber-400" },
  THIN:       { label: "Thin data",  className: "bg-zinc-500/10 text-zinc-400 border-zinc-500/25", dot: "bg-zinc-400" },
  SUSPICIOUS: { label: "Suspicious", className: "bg-red-500/10 text-red-400 border-red-500/25",    dot: "bg-red-400" },
  SKIP:       { label: "Skip",       className: "bg-zinc-800/60 text-zinc-500 border-zinc-700",    dot: "bg-zinc-600" },
};

export const CONFIDENCE_META: Record<Confidence, { label: string; className: string }> = {
  no_srp: { label: "No SRP yet",  className: "text-amber-400" },
  thin:   { label: "Thin comps",  className: "text-zinc-400" },
  ok:     { label: "Usable",      className: "text-sky-400" },
  strong: { label: "Strong",      className: "text-lime" },
};

/**
 * The one-line answer for a truth-table row: is there room to work in?
 * Buy at p25, sell at the median — that is the realistic flip, not min-to-max.
 */
export function edgeSummary(row: TruthRow): {
  headline: string;
  net: number | null;
  roi: number | null;
} {
  if (row.srp_reference === null) {
    return { headline: "Add a brand-new SRP to unlock the comparison.", net: null, roi: null };
  }
  if (row.resale_median === null || row.comp_count < row.min_comps) {
    return {
      headline: `Needs ${row.min_comps - row.comp_count} more comps before the margin means anything.`,
      net: null,
      roi: null,
    };
  }
  const buy = row.resale_p25 ?? row.resale_median;
  const { net, roi } = computeMargin({ buyPrice: buy, sellPrice: row.resale_median, feesPct: 0.05 });
  if (net <= 0) {
    return { headline: "The resale spread does not cover fees. No edge.", net, roi };
  }
  return {
    headline: `Buy near the 25th percentile, sell at the median: about ₱${net.toLocaleString("en-PH")} per unit.`,
    net,
    roi,
  };
}
