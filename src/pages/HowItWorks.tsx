import { Link } from "react-router-dom";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { php } from "@/lib/utils";

const WORKED_EXAMPLE = {
  item: "iPhone 13 128GB",
  srp: 40990,
  median: 27500,
  p25: 24000,
  ask: 23500,
  fees: 0.05,
  logistics: 350,
};

export default function HowItWorks() {
  const { srp, median, p25, ask, fees, logistics } = WORKED_EXAMPLE;
  const feeAmount = Math.round(median * fees);
  const net = median - ask - feeAmount - logistics;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <section className="container py-20">
        <p className="mb-4 text-xs uppercase tracking-[0.2em] text-lime">How it works</p>
        <h1 className="max-w-3xl font-display text-[clamp(2.25rem,5vw,3.75rem)] font-normal leading-[1.03] tracking-tight text-balance">
          A resale price only means something next to two other numbers.
        </h1>
        <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
          On its own, "₱23,500 for an iPhone 13" is noise. It becomes information when
          you know what the phone costs new, what everyone else is asking for the same
          phone right now, and what's left once fees and fare come out.
        </p>

        <div className="mt-14 grid gap-4 lg:grid-cols-3">
          <Card><CardContent className="p-7">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">1 · Brand new</p>
            <p className="mt-3 font-display text-3xl font-semibold tabular-nums">{php(srp)}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              What the {WORKED_EXAMPLE.item} costs from PH retailers today, weighted so
              official stores anchor the number and marketplace sellers only nudge it.
              This is the ceiling — nobody rational pays more used than new.
            </p>
          </CardContent></Card>

          <Card><CardContent className="p-7">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">2 · The resale market</p>
            <p className="mt-3 font-display text-3xl font-semibold tabular-nums">{php(median)}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              The median asking price across Carousell and Facebook Marketplace over 45 days.
              Median, not average, because one ₱90,000 troll listing shouldn't move your
              reference price. The middle half of the market sits near {php(p25)}–{php(median)}.
            </p>
          </CardContent></Card>

          <Card className="border-lime/25 bg-lime/[0.03]"><CardContent className="p-7">
            <p className="text-xs uppercase tracking-wide text-lime">3 · What's left for you</p>
            <p className="mt-3 font-display text-3xl font-semibold tabular-nums text-lime">{php(net)}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Buy at {php(ask)}, sell at the median {php(median)}, minus {php(feeAmount)} in fees
              and {php(logistics)} to get it moved and cleaned. That last number is the only one
              that decides whether the trip is worth it.
            </p>
          </CardContent></Card>
        </div>

        <div className="mt-16 max-w-3xl">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Where the numbers can lie to you</h2>
          <div className="mt-6 space-y-5 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Asking prices aren't sale prices.</span>{" "}
              Everything here is built on what sellers are asking, because that's what
              marketplaces publish. Real sale prices run below asking — how far below is
              something only your own sales history can tell you.
            </p>
            <p>
              <span className="font-medium text-foreground">A bargain that's too good isn't one.</span>{" "}
              Anything priced far below every other comp gets flagged Suspicious rather than
              Steal. In the PH market that pattern is usually bait, a locked device, or a
              parts unit — not a windfall.
            </p>
            <p>
              <span className="font-medium text-foreground">Thin data is worse than no data.</span>{" "}
              Under six comps an item shows "thin" and no verdict. Three asking prices are
              not a market, and a median built on them will lead you somewhere expensive.
            </p>
            <p>
              <span className="font-medium text-foreground">SRP goes stale.</span>{" "}
              PH retail prices move with sales, FX and new releases. Every capture is dated,
              so you can see how old the anchor is before you lean on it.
            </p>
          </div>

          <Button asChild size="lg" className="mt-10">
            <Link to="/signup">Start tracking your items</Link>
          </Button>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
