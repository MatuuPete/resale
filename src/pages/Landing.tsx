import { Link } from "react-router-dom";
import { ArrowUpRight, ScanLine, Scale, TrendingUp, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { TiltCard } from "@/components/marketing/TiltCard";
import { Orb } from "@/components/marketing/Orb";

const CARDS = [
  {
    title: "Brand-new SRP",
    body: "Live retail prices from Kimstore, DataBlitz, PC Express, Power Mac and the rest — the ceiling every resale price is measured against.",
    gradient: "bg-gradient-to-br from-[#ffb4a8] via-[#ff9d8f] to-[#f0857c]",
    rotate: "-rotate-[7deg]",
  },
  {
    title: "Resale market",
    body: "Carousell and Facebook Marketplace listings, cleaned and matched to a single canonical item so the median actually means something.",
    gradient: "bg-gradient-to-br from-[#7fe6d0] via-[#63d9e8] to-[#5cc7f0]",
    rotate: "-rotate-[2deg]",
  },
  {
    title: "Your edge",
    body: "The gap between the two, after fees and logistics. One number that tells you whether the flip is worth your afternoon.",
    gradient: "bg-gradient-to-br from-[#e8ecf2] via-[#dfe4ec] to-[#cdd5e0]",
    rotate: "rotate-[4deg]",
  },
];

const STEPS = [
  { icon: ScanLine, title: "Pull the listings", body: "Carousell and Facebook Marketplace flow in through the ingest endpoint and get matched to a canonical item." },
  { icon: Scale,    title: "Anchor to brand new", body: "Each item carries SRP captures from real PH retailers, weighted so official stores set the reference." },
  { icon: TrendingUp, title: "Read the spread",  body: "Median, quartiles and depreciation, plus the net margin after fees on the buy you're considering." },
  { icon: ShieldAlert, title: "Skip the traps",  body: "Anything priced far below every comp gets flagged as suspicious instead of celebrated as a steal." },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      {/* ------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[540px] w-[540px] rounded-full bg-cyan-500/10 blur-[130px]" />
        <div className="pointer-events-none absolute -left-32 top-1/3 h-[420px] w-[420px] rounded-full bg-lime/5 blur-[120px]" />

        <div className="container relative grid gap-8 pb-4 pt-14 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-20">
          <div className="animate-fade-up">
            <h1 className="font-display text-[clamp(2.75rem,8vw,5.5rem)] font-normal leading-[0.94] tracking-[-0.03em] text-balance">
              Know What It's
              <br />
              Really Worth
            </h1>

            <div className="mt-10 flex flex-col gap-6 lg:hidden">
              <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">
                ReSALE puts the brand-new Philippine SRP next to what the same item
                actually resells for — so you can see your margin before you commit.
              </p>
              <Button asChild size="lg" className="w-fit">
                <Link to="/truth-table">Start Now</Link>
              </Button>
            </div>
          </div>

          <div className="hidden flex-col items-start gap-7 pt-6 lg:flex">
            <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">
              ReSALE puts the brand-new Philippine SRP next to what the same item
              actually resells for — so you can see your margin before you commit.
            </p>
            <Button asChild size="lg" className="glow-lime">
              <Link to="/truth-table">Start Now</Link>
            </Button>
          </div>
        </div>

        {/* orb + card deck */}
        <div className="container relative">
          <div className="relative flex justify-center lg:justify-end lg:pr-10">
            <Orb />
          </div>

          <div className="relative z-10 -mt-24 flex gap-4 overflow-x-auto pb-10 pt-4 scrollbar-thin sm:-mt-32 lg:-mt-56 lg:overflow-visible">
            {CARDS.map((c) => (
              <TiltCard key={c.title} {...c} />
            ))}
          </div>

          <div className="-mt-4 flex flex-wrap items-end gap-x-6 gap-y-3 pb-16 lg:absolute lg:bottom-14 lg:right-6 lg:mt-0">
            <div>
              <p className="font-display text-[clamp(3rem,7vw,5rem)] font-medium leading-none tracking-tight">
                45<span className="text-lime">d</span>
              </p>
              <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                Rolling window of resale comps behind every median
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ how */}
      <section className="border-t border-white/5 py-24">
        <div className="container">
          <div className="max-w-2xl">
            <p className="mb-4 text-xs uppercase tracking-[0.2em] text-lime">The method</p>
            <h2 className="font-display text-[clamp(2rem,4.5vw,3.25rem)] font-normal leading-[1.05] tracking-tight text-balance">
              Two prices. One number that matters.
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">
              A resale price on its own tells you nothing. It only becomes information
              when you know what the thing costs new, what everyone else is asking, and
              what's left after fees.
            </p>
          </div>

          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <div key={s.title} className="group bg-background p-7 transition-colors hover:bg-card">
                <div className="mb-6 flex items-center justify-between">
                  <s.icon className="h-5 w-5 text-lime" />
                  <span className="font-display text-xs text-muted-foreground">0{i + 1}</span>
                </div>
                <h3 className="font-display text-[17px] font-semibold">{s.title}</h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ cta */}
      <section className="pb-24">
        <div className="container">
          <div className="relative overflow-hidden rounded-[32px] border border-border bg-card p-10 sm:p-16">
            <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-lime/10 blur-[100px]" />
            <div className="relative max-w-xl">
              <h2 className="font-display text-[clamp(1.9rem,4vw,3rem)] font-normal leading-[1.05] tracking-tight text-balance">
                Stop guessing at the margin.
              </h2>
              <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">
                Set up your watchlist, drop in the SRPs, and let the listings come to you.
                The comparison is done before you open the chat.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/signup">Create your account</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/truth-table" className="gap-1.5">
                    See the truth table <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
