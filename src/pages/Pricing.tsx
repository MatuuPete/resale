import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const PLANS = [
  {
    name: "Solo",
    price: "Free",
    blurb: "Everything you need to price your own flips.",
    features: [
      "Up to 10 tracked items",
      "Manual SRP captures",
      "CSV listing import",
      "Full truth table and margin calculator",
      "Unlimited candidates",
    ],
    cta: "Get started",
    to: "/signup",
  },
  {
    name: "Operator",
    price: "₱490",
    suffix: "/mo",
    blurb: "For people doing this weekly rather than occasionally.",
    featured: true,
    features: [
      "Unlimited tracked items",
      "Automated ingest endpoint + API keys",
      "Price history and depreciation curves",
      "Deal alerts by email",
      "Priority support",
    ],
    cta: "Start free trial",
    to: "/signup",
  },
  {
    name: "Shop",
    price: "Talk to us",
    blurb: "Multiple buyers working one shared catalog.",
    features: [
      "Everything in Operator",
      "Team accounts and shared candidates",
      "Custom retailer list and weights",
      "Bulk export",
    ],
    cta: "Get in touch",
    to: "/signup",
  },
];

export default function Pricing() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <section className="container py-20">
        <div className="max-w-2xl">
          <p className="mb-4 text-xs uppercase tracking-[0.2em] text-lime">Pricing</p>
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-normal leading-[1.03] tracking-tight text-balance">
            One good flip covers the year.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">
            Start free. Move up when the volume justifies it — not before.
          </p>
        </div>

        <div className="mt-14 grid gap-4 lg:grid-cols-3">
          {PLANS.map((p) => (
            <Card key={p.name} className={cn("flex flex-col", p.featured && "border-lime/30 bg-lime/[0.03]")}>
              <CardContent className="flex flex-1 flex-col p-7">
                {p.featured && (
                  <span className="mb-4 w-fit rounded-full bg-lime px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-950">
                    Most picked
                  </span>
                )}
                <h2 className="font-display text-lg font-semibold">{p.name}</h2>
                <p className="mt-3 font-display text-4xl font-semibold tracking-tight">
                  {p.price}
                  {p.suffix && <span className="text-base font-normal text-muted-foreground">{p.suffix}</span>}
                </p>
                <p className="mt-3 text-sm text-muted-foreground">{p.blurb}</p>

                <ul className="mt-7 flex-1 space-y-3 text-sm">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>

                <Button asChild variant={p.featured ? "default" : "outline"} className="mt-8 w-full">
                  <Link to={p.to}>{p.cta}</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <p className="mt-10 text-xs text-muted-foreground">
          Plans are a placeholder scaffold — no billing is wired up yet.
        </p>
      </section>

      <SiteFooter />
    </div>
  );
}
