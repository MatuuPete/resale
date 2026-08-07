import { computeStats, scoreTier, computeMargin, adjustForCondition } from "../src/lib/pricing";
import { parsePrice, matchItem } from "../src/lib/matching";
import { rowPassesBudget, listingPassesBudget, entryPrice, projectedNet, DEFAULT_BUDGET } from "../src/hooks/useBudget";

let fails = 0;
function eq(label: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
  else console.log(`ok   ${label}`);
}

// stats
const comps = [20000, 22000, 24000, 25000, 26000, 27000, 28000, 30000];
const s = computeStats(comps);
eq("median", s.median, 25500);
eq("p25", s.p25, 23500);
eq("count", s.count, 8);

// tiers
eq("no price -> REVIEW", scoreTier({price:null, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "REVIEW");
eq("thin comps -> THIN", scoreTier({price:20000, median:25500, comps:[1,2], minComps:6, dealPct:.18, stealPct:.30}).tier, "THIN");
eq("at median -> SKIP", scoreTier({price:25500, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "SKIP");
eq("8% under -> FAIR", scoreTier({price:23400, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "FAIR");
eq("20% under -> DEAL", scoreTier({price:20400, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "DEAL");
eq("35% under -> STEAL", scoreTier({price:16575, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "STEAL");
eq("80% under -> SUSPICIOUS", scoreTier({price:5000, median:25500, comps, minComps:6, dealPct:.18, stealPct:.30}).tier, "SUSPICIOUS");

// tight comps must not brand a real bargain as a scam
const tight = [25000,25100,25200,25300,25400,25500,25600,25700];
eq("tight comps, 32% under -> STEAL not SUSPICIOUS",
   scoreTier({price:17000, median:25300, comps:tight, minComps:6, dealPct:.18, stealPct:.30}).tier, "STEAL");

// margin
const m = computeMargin({buyPrice:23500, sellPrice:27500, feesPct:0.05, logisticsCost:350});
eq("fees", m.fees, 1375);
eq("net", m.net, 27500-23500-1375-350);
eq("breakEven", m.breakEvenBuy, 27500-1375-350);
eq("roi sign", m.roi! > 0, true);

// condition
eq("brand new uplift", adjustForCondition(20000, "brand_new"), 24000);
eq("for parts", adjustForCondition(20000, "for_parts"), 9000);

// price parsing
eq("peso sign+commas", parsePrice("₱26,500"), 26500);
eq("k suffix", parsePrice("P 4.5k"), 4500);
eq("php prefix", parsePrice("PHP 4500"), 4500);
eq("range -> null", parsePrice("5000-7000"), null);
eq("PM -> null", parsePrice("Please message"), null);
eq("free", parsePrice("free"), 0);
eq("plain number", parsePrice(12999), 12999);

// matching
const items: any = [
  { id:"a", match_any:["iphone 13","iphone13"], match_none:["mini","pro","for parts","icloud"] },
  { id:"b", match_any:["rtx 3060"], match_none:["3060 ti","laptop"] },
];
eq("matches iphone 13", matchItem("iPhone 13 128GB complete", items)?.id, "a");
eq("excludes pro", matchItem("iPhone 13 Pro Max 256GB", items), null);
eq("excludes icloud locked", matchItem("iphone 13 icloud locked", items), null);
eq("excludes 3060 ti", matchItem("RTX 3060 Ti 8GB", items), null);
eq("matches 3060", matchItem("Nvidia RTX 3060 12GB", items)?.id, "b");
eq("no match", matchItem("Random tsinelas", items), null);

// ---------------------------------------------------------------- budget filter
const row: any = {
  item_id: "x", min_comps: 6, comp_count: 20,
  resale_p25: 24000, resale_median: 27500, resale_p75: 30000,
  srp_reference: 40990,
};
const thinRow: any = { ...row, comp_count: 2, resale_p25: null, resale_median: null };

eq("entry price is p25", entryPrice(row), 24000);

const b = { ...DEFAULT_BUDGET, enabled: true, feesPct: 0.05, logisticsCost: 300 };
// buy 24000, sell 27500, fees 1375, logistics 300 -> net 1825
eq("projected net", projectedNet(row, b), 1825);

eq("disabled budget passes everything", rowPassesBudget(row, { ...b, enabled: false, maxSpend: 1 }), true);
eq("under max spend passes", rowPassesBudget(row, { ...b, maxSpend: 25000 }), true);
eq("over max spend fails", rowPassesBudget(row, { ...b, maxSpend: 20000 }), false);
eq("below min spend fails", rowPassesBudget(row, { ...b, minSpend: 30000 }), false);
eq("above min spend passes", rowPassesBudget(row, { ...b, minSpend: 10000 }), true);
eq("min profit met", rowPassesBudget(row, { ...b, minProfit: 1500 }), true);
eq("min profit not met", rowPassesBudget(row, { ...b, minProfit: 3000 }), false);
eq("combined max+profit", rowPassesBudget(row, { ...b, maxSpend: 25000, minProfit: 1500 }), true);
eq("thin row stays visible when unconstrained", rowPassesBudget(thinRow, { ...b }), true);
eq("thin row hidden when constrained", rowPassesBudget(thinRow, { ...b, maxSpend: 25000 }), false);

const listing: any = { price: 22000, resale_median: 27500 };
const noPrice: any = { price: null, resale_median: 27500 };
eq("listing under budget passes", listingPassesBudget(listing, { ...b, maxSpend: 25000 }), true);
eq("listing over budget fails", listingPassesBudget(listing, { ...b, maxSpend: 20000 }), false);
// 27500 - 22000 - 1375 - 300 = 3825
eq("listing meets min profit", listingPassesBudget(listing, { ...b, minProfit: 3800 }), true);
eq("listing misses min profit", listingPassesBudget(listing, { ...b, minProfit: 4000 }), false);
eq("PM listings survive the filter", listingPassesBudget(noPrice, { ...b, maxSpend: 100 }), true);

console.log(fails === 0 ? "\nALL PASS" : `\n${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
